-- ===========================================================================
-- 041 — News and Reviews on gallery, venue and directory pages (Julie, Batch
-- C 2: "A Reviews section with a visible review count and an option to submit
-- a review. A News section where the profile owner can add updates.").
-- Run on TEST first, then LIVE. Safe to run twice. Undo: 041_profile_news_reviews.revert.sql
-- ===========================================================================
--
-- profile_news — updates posted by the listing's owner (or an admin).
--   * Anyone who can see the listing can read its news.
--   * Only the listing's owner or an admin can post, edit or delete.
--
-- profile_review — reviews, held for admin approval (rule agreed with the
-- owner, 2026-12-18):
--   * Any signed-in member whose email is confirmed may review a listing,
--     once per listing, and never their own listing.
--   * A new review is 'pending'. Only admins see pending reviews (and the
--     reviewer sees their own). It shows publicly once an admin approves it.
--   * The reviewer may edit or delete their own review; an edit goes back to
--     'pending' for approval again.
--   * The listing's owner may reply to an approved review — the reply is the
--     only thing they can change.
--   * The reviewer's display name is filled in by the database from their
--     account, so nobody can post under someone else's name.
-- ===========================================================================

create schema if not exists private;

-- --------------------------------------------------------------- helpers
-- Owner of a listing (collector_profile.user_id), read past RLS.
create or replace function private.afc_listing_owner(p uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select user_id from public.collector_profile where id = p
$$;

create or replace function private.afc_email_confirmed() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select exists (select 1 from auth.users u
                 where u.id = auth.uid() and u.email_confirmed_at is not null)
$$;

grant usage on schema private to anon, authenticated;
grant execute on function private.afc_listing_owner(uuid) to anon, authenticated;
grant execute on function private.afc_email_confirmed() to authenticated;

-- ------------------------------------------------------------------ news
create table if not exists public.profile_news (
  id            uuid primary key default gen_random_uuid(),
  profile_id    uuid not null references public.collector_profile(id) on delete cascade,
  author_id     uuid default auth.uid(),
  title         text not null check (char_length(title) between 1 and 200),
  body          text not null default '' check (char_length(body) <= 5000),
  image_url     text,
  link_url      text check (link_url is null or link_url ~* '^https?://'),
  created_date  timestamptz not null default now(),
  updated_date  timestamptz not null default now()
);
create index if not exists idx_profile_news_profile on public.profile_news(profile_id, created_date desc);

alter table public.profile_news enable row level security;

drop policy if exists profile_news_read on public.profile_news;
-- The subquery runs under the reader's own RLS, so news of a listing they
-- cannot see (a draft, say) is hidden with it.
create policy profile_news_read on public.profile_news for select
  using (exists (select 1 from public.collector_profile p where p.id = profile_id));

drop policy if exists profile_news_write on public.profile_news;
create policy profile_news_write on public.profile_news for all
  using (public.is_admin() or private.afc_listing_owner(profile_id) = auth.uid())
  with check (public.is_admin() or private.afc_listing_owner(profile_id) = auth.uid());

create or replace function private.afc_profile_news_touch() returns trigger
language plpgsql as $$
begin
  new.updated_date := now();
  if tg_op = 'UPDATE' then
    new.profile_id := old.profile_id;   -- a post cannot move to another listing
    new.author_id := old.author_id;
    new.created_date := old.created_date;
  end if;
  return new;
end $$;
drop trigger if exists afc_profile_news_touch on public.profile_news;
create trigger afc_profile_news_touch before insert or update on public.profile_news
  for each row execute function private.afc_profile_news_touch();

grant select on public.profile_news to anon, authenticated;
grant insert, update, delete on public.profile_news to authenticated;

-- --------------------------------------------------------------- reviews
create table if not exists public.profile_review (
  id             uuid primary key default gen_random_uuid(),
  profile_id     uuid not null references public.collector_profile(id) on delete cascade,
  reviewer_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reviewer_name  text not null default '',
  rating         int  not null check (rating between 1 and 5),
  body           text not null check (char_length(body) between 1 and 3000),
  status         text not null default 'pending' check (status in ('pending','approved','rejected')),
  review_note    text,
  reviewed_by    uuid,
  reviewed_date  timestamptz,
  reply          text check (reply is null or char_length(reply) <= 2000),
  reply_date     timestamptz,
  created_date   timestamptz not null default now(),
  updated_date   timestamptz not null default now(),
  unique (profile_id, reviewer_id)
);
create index if not exists idx_profile_review_profile on public.profile_review(profile_id, status);
create index if not exists idx_profile_review_status on public.profile_review(status, created_date);

alter table public.profile_review enable row level security;

drop policy if exists profile_review_read on public.profile_review;
create policy profile_review_read on public.profile_review for select
  using (
    (status = 'approved' and exists (select 1 from public.collector_profile p where p.id = profile_id))
    or reviewer_id = auth.uid()
    or public.is_admin()
  );

drop policy if exists profile_review_insert on public.profile_review;
create policy profile_review_insert on public.profile_review for insert to authenticated
  with check (
    reviewer_id = auth.uid()
    and private.afc_email_confirmed()
    and coalesce(private.afc_listing_owner(profile_id)::text, '') <> auth.uid()::text
    and exists (select 1 from public.collector_profile p where p.id = profile_id)
  );

drop policy if exists profile_review_update on public.profile_review;
create policy profile_review_update on public.profile_review for update to authenticated
  using (
    public.is_admin() or reviewer_id = auth.uid()
    or (status = 'approved' and private.afc_listing_owner(profile_id) = auth.uid())
  )
  with check (true);  -- what each of them may change is decided by the trigger

drop policy if exists profile_review_delete on public.profile_review;
create policy profile_review_delete on public.profile_review for delete to authenticated
  using (public.is_admin() or reviewer_id = auth.uid());

create or replace function private.afc_profile_review_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  admin boolean := public.is_admin();
begin
  if tg_op = 'INSERT' then
    -- Always starts pending, with the name from the reviewer's own account.
    new.status := 'pending';
    new.review_note := null; new.reviewed_by := null; new.reviewed_date := null;
    new.reply := null; new.reply_date := null;
    new.reviewer_name := coalesce(nullif(trim((select full_name from public.profiles where id = new.reviewer_id)), ''), 'Member');
    new.created_date := now(); new.updated_date := now();
    return new;
  end if;

  -- The SQL editor and server jobs run with no signed-in user (members never
  -- can: updates are granted to signed-in users only). Leave those alone.
  if me is null then
    new.updated_date := now();
    return new;
  end if;

  -- Never movable to another listing or reviewer.
  new.profile_id := old.profile_id;
  new.reviewer_id := old.reviewer_id;
  new.reviewer_name := old.reviewer_name;
  new.created_date := old.created_date;

  if admin then
    if new.status is distinct from old.status then
      new.reviewed_by := me; new.reviewed_date := now();
    end if;
    if new.reply is distinct from old.reply then new.reply_date := now(); end if;
  elsif me = old.reviewer_id then
    -- The reviewer: rating and text only; any change goes back for approval.
    new.reply := old.reply; new.reply_date := old.reply_date;
    new.review_note := old.review_note;
    if new.rating is distinct from old.rating or new.body is distinct from old.body then
      new.status := 'pending'; new.reviewed_by := null; new.reviewed_date := null;
    else
      new.status := old.status; new.reviewed_by := old.reviewed_by; new.reviewed_date := old.reviewed_date;
    end if;
  elsif me = private.afc_listing_owner(old.profile_id) then
    -- The listing's owner: the reply only.
    new.rating := old.rating; new.body := old.body; new.status := old.status;
    new.review_note := old.review_note; new.reviewed_by := old.reviewed_by; new.reviewed_date := old.reviewed_date;
    new.reply := nullif(trim(coalesce(new.reply, '')), '');
    new.reply_date := case when new.reply is distinct from old.reply then now() else old.reply_date end;
  else
    raise exception 'Not allowed to change this review';
  end if;
  new.updated_date := now();
  return new;
end $$;
drop trigger if exists afc_profile_review_guard on public.profile_review;
create trigger afc_profile_review_guard before insert or update on public.profile_review
  for each row execute function private.afc_profile_review_guard();

grant select on public.profile_review to anon, authenticated;
grant insert, update, delete on public.profile_review to authenticated;

-- Check: both tables exist and start empty.
select (select count(*) from public.profile_news) as news,
       (select count(*) from public.profile_review) as reviews;
