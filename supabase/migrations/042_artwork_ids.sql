-- ===========================================================================
-- 042 — every artwork gets a stable id, so it can have its own page (Julie,
-- Batch C 3: artwork detail page) and saved works keep pointing at the right
-- piece (C5: "each linked to its artwork detail page").
-- Run on TEST first, then LIVE. Safe to run twice. Undo: 042_artwork_ids.revert.sql
-- ===========================================================================
--
-- Artworks live inside artist_profile.portfolio_works (a list). Until now a
-- work had no id of its own: a saved work was remembered as
-- "<artist>-work-<position>", which points at the wrong piece as soon as the
-- artist reorders or deletes a work.
--
--   1. Every work in every list gets an "id" (10 letters/digits). Works that
--      already have one keep it. Order and every other field are unchanged.
--   2. From now on the database adds an id to any new work when the profile
--      is saved, whoever saves it (artist, admin, import).
--   3. collected_work gets a work_id column, filled in for existing saved
--      works from their old "<artist>-work-<position>" reference.
--
-- The one-off fill does NOT change anyone's "last updated" date, so lists
-- sorted by it keep their order.
-- ===========================================================================

create schema if not exists private;

-- An id for each work that lacks one (or repeats an earlier one in the list).
create or replace function private.afc_work_ids(works jsonb) returns jsonb
language plpgsql volatile as $$
declare
  w jsonb;
  out jsonb := '[]'::jsonb;
  seen text[] := '{}';
  wid text;
begin
  if works is null or jsonb_typeof(works) <> 'array' then
    return works;
  end if;
  for w in select value from jsonb_array_elements(works) loop
    if jsonb_typeof(w) = 'object' then
      wid := nullif(trim(coalesce(w->>'id', '')), '');
      if wid is null or wid = any(seen) then
        wid := substr(md5(random()::text || clock_timestamp()::text), 1, 10);
        w := w || jsonb_build_object('id', wid);
      end if;
      seen := seen || wid;
    end if;
    out := out || jsonb_build_array(w);
  end loop;
  return out;
end $$;

create or replace function private.afc_artist_work_ids() returns trigger
language plpgsql as $$
begin
  new.portfolio_works := private.afc_work_ids(new.portfolio_works);
  return new;
end $$;

drop trigger if exists afc_artist_work_ids on public.artist_profile;
create trigger afc_artist_work_ids
  before insert or update of portfolio_works on public.artist_profile
  for each row execute function private.afc_artist_work_ids();

alter table public.collected_work add column if not exists work_id text;
create index if not exists idx_collected_work_id on public.collected_work(work_id);

-- One-off fill. The updated_date triggers are paused only for this, inside
-- one block, so if anything fails nothing is changed and they stay on.
do $$
begin
  alter table public.artist_profile disable trigger set_updated_date;
  alter table public.collected_work disable trigger set_updated_date;

  update public.artist_profile
     set portfolio_works = private.afc_work_ids(portfolio_works)
   where jsonb_typeof(portfolio_works) = 'array'
     and exists (select 1 from jsonb_array_elements(portfolio_works) w
                 where jsonb_typeof(w) = 'object' and coalesce(w->>'id', '') = '');

  update public.collected_work c
     set work_id = a.portfolio_works -> (substring(c.work_ref from '-work-(\d+)$'))::int ->> 'id'
    from public.artist_profile a
   where c.work_id is null
     and c.work_ref ~ '-work-\d+$'
     and (a.slug = c.artist_id or a.id::text = c.artist_id);

  alter table public.artist_profile enable trigger set_updated_date;
  alter table public.collected_work enable trigger set_updated_date;
end $$;

-- Check: works without an id (should be 0), saved works linked / not linked.
select
  (select count(*) from public.artist_profile a, jsonb_array_elements(a.portfolio_works) w
    where jsonb_typeof(a.portfolio_works) = 'array' and jsonb_typeof(w) = 'object'
      and coalesce(w->>'id', '') = '') as works_without_id,
  (select count(*) from public.artist_profile a, jsonb_array_elements(a.portfolio_works) w
    where jsonb_typeof(a.portfolio_works) = 'array') as works_total,
  (select count(*) from public.collected_work where work_id is not null) as saved_linked,
  (select count(*) from public.collected_work where work_id is null) as saved_not_linked;
