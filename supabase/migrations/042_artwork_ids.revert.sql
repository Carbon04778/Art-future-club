-- Undo 042: stop adding artwork ids and drop the saved-work link column.
-- The "id" already written into each work is left in place (harmless: the
-- app before 042 ignores it), so artwork page links keep working if 042 is
-- run again later.
drop trigger if exists afc_artist_work_ids on public.artist_profile;
drop function if exists private.afc_artist_work_ids();
drop function if exists private.afc_work_ids(jsonb);
drop index if exists public.idx_collected_work_id;
alter table public.collected_work drop column if exists work_id;
select exists (select 1 from pg_trigger where tgname = 'afc_artist_work_ids') as trigger_still_there;
