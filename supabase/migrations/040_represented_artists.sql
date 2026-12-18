-- ===========================================================================
-- 040 — galleries list the AFC artists they represent (Julie, Batch C 1:
-- 'Replace the "Works" section with "Represented Artists." Allow galleries to
-- link to the existing Art Future Club profiles of artists they represent.').
-- Run on TEST first, then LIVE. Safe to run twice. Undo: 040_represented_artists.revert.sql
-- ===========================================================================
--
-- One new column on collector_profile: the ids of the artist_profile rows the
-- gallery represents, in the order the gallery put them.
--   * Written by the same people who can already edit the listing (its owner,
--     or an admin) — the existing update policies cover it; nothing new there.
--   * The 017 moderation trigger only guards status and review fields, so
--     saving this does not send a published gallery back for review.
--   * An id whose artist is later removed or unpublished is simply not shown;
--     the page only displays approved artist profiles.
--   * At most 200 per gallery, so a bad script cannot grow a row without end.
-- ===========================================================================

alter table public.collector_profile
  add column if not exists represented_artist_ids uuid[] not null default '{}';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'collector_profile_represented_artists_max'
  ) then
    alter table public.collector_profile
      add constraint collector_profile_represented_artists_max
      check (cardinality(represented_artist_ids) <= 200);
  end if;
end $$;

-- Check: the column exists and every row has an empty list to start with.
select count(*) as listings,
       count(*) filter (where cardinality(represented_artist_ids) > 0) as with_artists
from public.collector_profile;
