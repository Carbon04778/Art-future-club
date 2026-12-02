-- ===========================================================================
-- 037 — email automations (Batch F): the outbox, preferences and settings
-- Run once, in TEST first, then LIVE. Safe to re-run.
-- Undo: 037_email.revert.sql
-- ===========================================================================
--
-- Things that happen on the site (a message, an inquiry, a profile submitted
-- or reviewed, an event waiting for a gallery) put an email in public.email_outbox.
-- Nothing is sent from the database. The site's sender (api/email-send.js)
-- delivers the outbox, and applies:
--   * the master switch (off until turned on in Admin → Emails),
--   * test mode (every email goes to the test address instead),
--   * each person's choices and unsubscribe (email_preference),
--   * at most one non-urgent email per person per day.
--
-- Starts with sending OFF and test mode ON. No existing row changes.
-- ===========================================================================

begin;

create table if not exists public.email_settings (
  id              boolean primary key default true check (id),
  enabled         boolean not null default false,
  test_mode       boolean not null default true,
  test_recipients text[] not null default '{}',
  admin_emails    text[] not null default '{}',
  -- Reminders to accounts that never set up a profile: off until agreed.
  profile_reminders boolean not null default false,
  updated_date    timestamptz not null default now()
);
insert into public.email_settings (id) values (true) on conflict do nothing;

create table if not exists public.email_outbox (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null,
  to_user      uuid,
  to_email     text,
  to_admins    boolean not null default false,
  data         jsonb not null default '{}',
  -- One email per key: repeats are merged or dropped, never sent twice.
  dedupe_key   text unique,
  status       text not null default 'queued' check (status in ('queued','sending','sent','skipped','failed')),
  reason       text,
  attempts     int not null default 0,
  send_after   timestamptz not null default now(),
  sent_at      timestamptz,
  sent_to      text,
  provider_id  text,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now()
);
create index if not exists email_outbox_due on public.email_outbox (status, send_after);
create index if not exists email_outbox_user on public.email_outbox (to_user, sent_at desc);

create table if not exists public.email_preference (
  email        text primary key,
  token        uuid not null unique default gen_random_uuid(),
  unsub_all    boolean not null default false,
  -- Categories this person has turned off: updates, messages, reminders, activity, newsletter.
  off          text[] not null default '{}',
  -- Opt-in only: weekly event picks, open calls.
  opted_in     text[] not null default '{}',
  updated_date timestamptz not null default now()
);

-- ------------------------------------------------------------- who can see
alter table public.email_settings add column if not exists profile_reminders boolean not null default false;

alter table public.email_settings   enable row level security;
alter table public.email_outbox     enable row level security;
alter table public.email_preference enable row level security;
drop policy if exists email_settings_admin on public.email_settings;
create policy email_settings_admin on public.email_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists email_outbox_admin on public.email_outbox;
create policy email_outbox_admin on public.email_outbox for select to authenticated using (public.is_admin());
-- Preferences are read and changed only through the site's server (by token).
revoke all on public.email_settings, public.email_outbox, public.email_preference from anon, authenticated;
grant select, update on public.email_settings to authenticated;
grant select on public.email_outbox to authenticated;
grant all on public.email_settings, public.email_outbox, public.email_preference to service_role;

-- ------------------------------------------------------------ the outbox
create or replace function public.email_enqueue(p_kind text, p_user uuid, p_email text, p_key text,
  p_data jsonb default '{}', p_after interval default '0', p_admins boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.email_outbox (kind, to_user, to_email, to_admins, data, dedupe_key, send_after)
  values (p_kind, p_user, lower(nullif(trim(p_email), '')), p_admins, coalesce(p_data, '{}'), p_key, now() + p_after)
  on conflict (dedupe_key) do update
    -- Grouped emails (messages): count up while still waiting to be sent.
    set data = case when public.email_outbox.status = 'queued'
                    then public.email_outbox.data || jsonb_build_object('count', coalesce((public.email_outbox.data->>'count')::int, 1) + 1)
                    else public.email_outbox.data end,
        updated_date = now();
exception when others then
  -- An email must never stop the action that caused it.
  raise warning 'email_enqueue % failed: %', p_kind, sqlerrm;
end $$;
revoke all on function public.email_enqueue(text, uuid, text, text, jsonb, interval, boolean) from public, anon, authenticated;

-- A new account: welcome, after a few minutes. The sender only sends it once
-- the owner has confirmed the address (bots sign up with strangers' emails).
create or replace function public.email_on_profile_new() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.email_enqueue('welcome', new.id, new.email, 'welcome:' || new.id, '{}'::jsonb, interval '10 minutes');
  return new;
end $$;
drop trigger if exists trg_email_profile_new on public.profiles;
create trigger trg_email_profile_new after insert on public.profiles for each row execute function public.email_on_profile_new();

-- A message: grouped per person per hour, sent ten minutes after the first.
create or replace function public.email_on_message() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.email_enqueue('message', new.recipient_id, null,
    'message:' || new.recipient_id || ':' || to_char(date_trunc('hour', now()), 'YYYYMMDDHH24'),
    jsonb_build_object('from', coalesce(new.sender_name, 'A member'), 'count', 1), interval '10 minutes');
  return new;
end $$;
drop trigger if exists trg_email_message on public.message;
create trigger trg_email_message after insert on public.message for each row execute function public.email_on_message();

-- An inquiry about a work: straight away, it may be a sale.
create or replace function public.email_on_inquiry() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.artist_user_id is not null then
    perform public.email_enqueue('inquiry', new.artist_user_id, null, 'inquiry:' || new.id,
      jsonb_build_object('buyer', new.buyer_name, 'work', new.work_title, 'kind', new.type, 'price', new.price, 'currency', new.currency));
  end if;
  return new;
end $$;
drop trigger if exists trg_email_inquiry on public.inquiry;
create trigger trg_email_inquiry after insert on public.inquiry for each row execute function public.email_on_inquiry();

-- A profile submitted, approved or sent back.
create or replace function public.email_on_profile_status() returns trigger language plpgsql security definer set search_path = public as $$
declare kind_label text := case when tg_table_name = 'artist_profile' then 'artist' else 'space' end;
        d jsonb;
begin
  if new.user_id is null or new.status is not distinct from old.status then return new; end if;
  d := jsonb_build_object('name', new.display_name, 'kind', kind_label, 'id', new.id, 'slug', new.slug, 'type', case when kind_label = 'space' then (to_jsonb(new)->>'type') end);
  if new.status = 'pending' then
    perform public.email_enqueue('profile_submitted', new.user_id, null, 'submitted:' || new.id || ':' || to_char(now(), 'YYYYMMDDHH24MI'), d);
    perform public.email_enqueue('admin_review', null, null, 'admin_review:' || new.id || ':' || to_char(now(), 'YYYYMMDDHH24MI'), d, '0', true);
  elsif new.status = 'approved' and old.status in ('pending', 'rejected', 'draft') then
    perform public.email_enqueue('profile_approved', new.user_id, null, 'approved:' || new.id || ':' || to_char(now(), 'YYYYMMDDHH24MI'), d);
  elsif new.status = 'rejected' then
    perform public.email_enqueue('profile_changes', new.user_id, null, 'changes:' || new.id || ':' || to_char(now(), 'YYYYMMDDHH24MI'), d || jsonb_build_object('note', new.review_note));
  end if;
  return new;
end $$;
drop trigger if exists trg_email_artist_status on public.artist_profile;
create trigger trg_email_artist_status after update of status on public.artist_profile for each row execute function public.email_on_profile_status();
drop trigger if exists trg_email_collector_status on public.collector_profile;
create trigger trg_email_collector_status after update of status on public.collector_profile for each row execute function public.email_on_profile_status();

-- A request to change account type, decided.
create or replace function public.email_on_switch() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('approved', 'rejected') and old.status = 'pending' then
    perform public.email_enqueue('switch_decided', new.user_id, null, 'switch:' || new.id,
      jsonb_build_object('approved', new.status = 'approved', 'to', new.to_type, 'note', new.review_note));
  end if;
  return new;
end $$;
drop trigger if exists trg_email_switch on public.profile_switch_request;
create trigger trg_email_switch after update of status on public.profile_switch_request for each row execute function public.email_on_switch();

-- A newsletter signup: welcome.
create or replace function public.email_on_subscribe() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.consent then perform public.email_enqueue('newsletter_welcome', null, new.email, 'nl:' || lower(new.email), '{}'::jsonb, interval '2 minutes'); end if;
  return new;
end $$;
drop trigger if exists trg_email_subscribe on public.newsletter_subscriber;
create trigger trg_email_subscribe after insert on public.newsletter_subscriber for each row execute function public.email_on_subscribe();

-- AI events: waiting for a gallery owner, and the owner's answer.
create or replace function public.email_on_ai_draft() returns trigger language plpgsql security definer set search_path = public as $$
declare owner_id uuid; d jsonb;
begin
  if new.state is not distinct from old.state then return new; end if;
  d := jsonb_build_object('title', new.title, 'start', new.start_date, 'end', new.end_date, 'venue', new.venue, 'note', new.note);
  if new.state = 'awaiting_organiser' then
    select user_id into owner_id from public.collector_profile where id = new.listing_id;
    if owner_id is not null then
      perform public.email_enqueue('ai_awaiting', owner_id, null, 'ai_await:' || new.id || ':' || coalesce(to_char(new.admin_at, 'YYYYMMDDHH24MISS'), 'x'), d);
    end if;
  elsif old.state = 'awaiting_organiser' and new.state in ('published', 'changes', 'declined') then
    perform public.email_enqueue('ai_owner_replied', null, null, 'ai_reply:' || new.id || ':' || new.state || ':' || to_char(now(), 'YYYYMMDDHH24MI'),
      d || jsonb_build_object('answer', new.state), '0', true);
  end if;
  return new;
end $$;
drop trigger if exists trg_email_ai_draft on public.ai_event_draft;
create trigger trg_email_ai_draft after update of state on public.ai_event_draft for each row execute function public.email_on_ai_draft();

notify pgrst, 'reload schema';
commit;

-- Check
select (select to_jsonb(e) from private.afc_environment e limit 1) as this_project,
       (select enabled from public.email_settings) as sending_on,
       (select test_mode from public.email_settings) as test_mode,
       (select count(*) from public.email_outbox) as outbox;
