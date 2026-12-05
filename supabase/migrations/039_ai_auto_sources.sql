-- ===========================================================================
-- 039 — every published gallery with a website joins the AI events list
-- automatically (Julie, 03/12 and 05/12: "any new added will also be included").
-- Run on TEST first, then LIVE. Safe to run twice. Undo: 039_ai_auto_sources.revert.sql
-- ===========================================================================
--
-- When a gallery / venue is published (status becomes 'approved'), or a
-- published one gets a new website, it is added to ai_event_source — the same
-- row Admin → AI events → "Add" makes. Skipped, exactly like that button:
--   * no website, or only a social page (Instagram, Facebook, Linktree, …)
--   * already on the list, or its website already is (through another listing)
--   * collectors, curators, advisors, art stores, framers, printers
-- A gallery an admin switched off stays off: it is still on the list.
-- If anything here goes wrong the listing still saves; it just isn't added.
-- ===========================================================================

create schema if not exists private;

-- "https://www.Gallery.com/en/" → "gallery.com/en", as the site compares them
-- (siteKey in src/lib/aiEvents.js).
create or replace function private.afc_site_key(u text) returns text
language sql immutable as $$
  select case when trim(coalesce(u, '')) ~* '^https?://[^/?#[:space:]]+' then
    regexp_replace(
      regexp_replace(lower(substring(trim(u) from '^[A-Za-z]+://([^?#]*)')), '/+$', ''),
      '^www\.', '')
  end
$$;

create or replace function private.afc_is_social(k text) returns boolean
language sql immutable as $$
  select split_part(coalesce(k, ''), '/', 1) ~ '(^|\.)(instagram|facebook|linktr|twitter|x|tiktok|youtube|linkedin|artsy|wa|weixin|google)\.(com|ee|me|qq|net)$'
      or split_part(coalesce(k, ''), '/', 1) ~ '^(maps|sites)\.google\.'
$$;

create or replace function private.afc_ai_auto_source() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare
  k text;
begin
  if new.status is distinct from 'approved' then return new; end if;
  if tg_op = 'UPDATE' and old.status is not distinct from new.status
     and old.website is not distinct from new.website then return new; end if;
  if coalesce(new.type, '') in ('Collector', 'Curator', 'Advisor', 'Art Store', 'Framer', 'Printer') then return new; end if;
  k := private.afc_site_key(new.website);
  if coalesce(k, '') = '' or private.afc_is_social(k) then return new; end if;
  if exists (select 1 from public.ai_event_source s
             where s.listing_id = new.id or private.afc_site_key(s.url) = k) then return new; end if;
  insert into public.ai_event_source (listing_id, name, url, city)
  values (new.id, coalesce(nullif(trim(new.display_name), ''), split_part(k, '/', 1)), trim(new.website), nullif(trim(new.based_in), ''))
  on conflict (listing_id) do nothing;
  return new;
exception when others then
  -- Never stop a gallery from being saved because of the AI list.
  return new;
end $$;

drop trigger if exists afc_ai_auto_source on public.collector_profile;
create trigger afc_ai_auto_source
  after insert or update of status, website on public.collector_profile
  for each row execute function private.afc_ai_auto_source();

-- Check
select (select count(*) from public.ai_event_source) as on_ai_list,
       exists (select 1 from pg_trigger where tgname = 'afc_ai_auto_source') as auto_add_on;
