-- ===========================================================================
-- 044 — L3 (Julie, 12/2026): a gallery can let Art Future Club publish the
-- exhibitions it finds for it, and still post its own.
--
--   collector_profile.afc_may_publish  boolean, NULL = not asked yet (treated
--   as no). Set by the listing's owner (their Edit Profile / the question on
--   their page) or by an admin who has their agreement.
--
--   ai_event_review: when an admin approves a draft for a CLAIMED listing that
--   allows it, the event is published at once instead of waiting for the
--   gallery. New admin action 'publish_allowed' publishes a draft already
--   waiting for a gallery that has since allowed it.
--
-- The function body is 036's with exactly these edits (built by a script, not
-- retyped). The guard below refuses to run if the database's current function
-- is not 036's (or this file's), so nothing unseen is overwritten.
-- Safe to re-run. Revert: 044_afc_may_publish.revert.sql
-- ===========================================================================

begin;

do $guard$
declare live text;
begin
  select replace(p.prosrc, chr(13), '') into live from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'ai_event_review';
  if live is null then raise exception '044: public.ai_event_review was not found. Nothing changed.'; end if;
  if md5(live) <> 'e3a5e447a9c6ab8451f2ca53cafa833a' and md5(live) <> 'b1c14506b5fa4bf961dbab30fb961af9' then
    raise exception '044: public.ai_event_review on this database is not the version in 036 (nor 044). Nothing changed - send the owner''s pg_get_functiondef output to the developer.';
  end if;
end $guard$;

alter table public.collector_profile add column if not exists afc_may_publish boolean;
comment on column public.collector_profile.afc_may_publish is
  'L3: true = Art Future Club may publish events it finds for this listing without the owner approving each one. NULL = not asked yet (treated as false).';

create or replace function public.ai_event_review(
  p_draft uuid, p_action text, p_patch jsonb default '{}', p_note text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  d public.ai_event_draft;
  owner_id uuid;
  trial boolean;
  next_state text;
  may_publish boolean;
begin
  if not public.is_admin() then raise exception 'Only an admin can review AI events.'; end if;
  select * into d from public.ai_event_draft where id = p_draft for update;
  if not found then raise exception 'This draft no longer exists.'; end if;
  if d.state = 'published' then raise exception 'This event is already published.'; end if;

  if p_patch is not null and p_patch <> '{}'::jsonb then
    update public.ai_event_draft set
      title       = coalesce(nullif(trim(p_patch->>'title'), ''), title),
      description = case when p_patch ? 'description' then nullif(trim(p_patch->>'description'), '') else description end,
      event_type  = coalesce(nullif(p_patch->>'event_type', ''), event_type),
      start_date  = case when p_patch ? 'start_date' then nullif(p_patch->>'start_date', '')::date else start_date end,
      end_date    = case when p_patch ? 'end_date' then nullif(p_patch->>'end_date', '')::date else end_date end,
      start_time  = case when p_patch ? 'start_time' then nullif(p_patch->>'start_time', '')::time else start_time end,
      end_time    = case when p_patch ? 'end_time' then nullif(p_patch->>'end_time', '')::time else end_time end,
      timezone    = case when p_patch ? 'timezone' then nullif(p_patch->>'timezone', '') else timezone end,
      venue       = case when p_patch ? 'venue' then nullif(trim(p_patch->>'venue'), '') else venue end,
      address     = case when p_patch ? 'address' then nullif(trim(p_patch->>'address'), '') else address end,
      chapter     = case when p_patch ? 'chapter' then nullif(p_patch->>'chapter', '') else chapter end,
      organiser   = case when p_patch ? 'organiser' then nullif(trim(p_patch->>'organiser'), '') else organiser end,
      booking_url = case when p_patch ? 'booking_url' then nullif(trim(p_patch->>'booking_url'), '') else booking_url end,
      photo_url   = case when p_patch ? 'photo_url' then nullif(trim(p_patch->>'photo_url'), '') else photo_url end,
      photo_focal_x = case when p_patch ? 'photo_focal_x' then least(100, greatest(0, round((p_patch->>'photo_focal_x')::numeric)))::smallint else photo_focal_x end,
      photo_focal_y = case when p_patch ? 'photo_focal_y' then least(100, greatest(0, round((p_patch->>'photo_focal_y')::numeric)))::smallint else photo_focal_y end,
      updated_date = now()
    where id = p_draft returning * into d;
    if d.photo_url is not null and d.photo_url !~* '^https://' then raise exception 'The photo must be uploaded here.'; end if;
    -- A link shown to visitors must be a web link, never javascript: or data:.
    if d.booking_url is not null and d.booking_url !~* '^https?://' then raise exception 'The booking link must start with http:// or https://'; end if;
    -- What the organiser is looking at just changed: admin approves again.
    if d.state = 'awaiting_organiser' then
      update public.ai_event_draft set state = 'new', admin_by = null, admin_at = null where id = p_draft returning * into d;
    end if;
  end if;

  if p_action = 'save' then next_state := d.state;
  elsif p_action = 'reject' then
    next_state := 'rejected';
    update public.ai_event_draft set state = 'rejected', note = p_note, updated_date = now() where id = p_draft;
  elsif p_action = 'restore' then
    if d.state not in ('rejected','declined','checked') then raise exception 'Only a closed draft can be restored.'; end if;
    next_state := 'new';
    update public.ai_event_draft set state = 'new', note = null, admin_by = null, admin_at = null,
      organiser_by = null, organiser_at = null, updated_date = now() where id = p_draft;
  elsif p_action in ('keep_both','update_existing') then
    if d.duplicate_of is null then raise exception 'This draft has no duplicate to resolve.'; end if;
    update public.ai_event_draft set
      update_of = case when p_action = 'update_existing' then duplicate_of else update_of end,
      duplicate_of = null, updated_date = now() where id = p_draft;
    next_state := d.state;
  elsif p_action = 'approve' then
    if d.state not in ('new','changes','checked') then raise exception 'This draft is not waiting for admin approval.'; end if;
    if d.start_date is null then raise exception 'Add the start date first.'; end if;
    if d.venue is null and d.address is null then raise exception 'Add the location first.'; end if;
    if d.chapter is null then raise exception 'Choose the chapter first (or Other).'; end if;
    if d.end_date is not null and d.end_date < d.start_date then raise exception 'The end date is before the start date.'; end if;
    if coalesce(d.end_date, d.start_date) < current_date then raise exception 'This event has already ended.'; end if;
    if d.start_time is not null and not exists (select 1 from pg_timezone_names where name = d.timezone) then
      raise exception 'Choose the time zone, because this event has a time.'; end if;
    if d.duplicate_of is not null then raise exception 'Decide about the possible duplicate first.'; end if;
    select trial_mode into trial from public.ai_event_settings where id;
    -- L3: a gallery that allows AFC to publish for it skips its own approval.
    select user_id, afc_may_publish into owner_id, may_publish from public.collector_profile where id = d.listing_id;
    update public.ai_event_draft set admin_by = auth.uid(), admin_at = now(), note = null, updated_date = now() where id = p_draft;
    if coalesce(trial, true) then
      next_state := 'checked';
      update public.ai_event_draft set state = 'checked' where id = p_draft;
    elsif owner_id is not null and not coalesce(may_publish, false) then
      next_state := 'awaiting_organiser';
      update public.ai_event_draft set state = 'awaiting_organiser' where id = p_draft;
    else
      perform public.ai_event_publish(p_draft);
      next_state := 'published';
    end if;
  elsif p_action = 'publish_allowed' then
    -- L3: waiting for a gallery that has since allowed AFC to publish for it.
    if d.state <> 'awaiting_organiser' then raise exception 'This event is not waiting for the gallery.'; end if;
    select afc_may_publish into may_publish from public.collector_profile where id = d.listing_id;
    if not coalesce(may_publish, false) then raise exception 'This gallery has not allowed Art Future Club to publish for it.'; end if;
    if coalesce(d.end_date, d.start_date) < current_date then raise exception 'This event has already ended.'; end if;
    -- Through 'new' first: going straight from awaiting_organiser to published
    -- would email the admin that the gallery replied, which it did not (037).
    update public.ai_event_draft set state = 'new', updated_date = now() where id = p_draft;
    perform public.ai_event_publish(p_draft);
    next_state := 'published';
  else raise exception 'Unknown action.';
  end if;

  insert into public.ai_event_log (draft_id, actor, action, note) values (p_draft, auth.uid(), 'admin:' || p_action, p_note);
  return next_state;
end $$;

revoke all on function public.ai_event_review(uuid, text, jsonb, text) from public, anon;
grant execute on function public.ai_event_review(uuid, text, jsonb, text) to authenticated;

notify pgrst, 'reload schema';
commit;

-- Check
select (select to_jsonb(e) from private.afc_environment e limit 1) as this_project,
       (select count(*) from information_schema.columns
         where table_schema = 'public' and table_name = 'collector_profile' and column_name = 'afc_may_publish') as column_added,
       (select position('publish_allowed' in prosrc) > 0 from pg_proc where proname = 'ai_event_review') as review_updated,
       (select count(*) from public.collector_profile where afc_may_publish) as galleries_allowing,
       (select count(*) from public.ai_event_draft where state = 'awaiting_organiser') as waiting_for_galleries;
