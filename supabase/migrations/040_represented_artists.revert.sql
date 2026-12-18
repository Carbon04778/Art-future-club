-- Undo 040: galleries no longer store the artists they represent.
-- This deletes every gallery's list of represented artists. The artist
-- profiles themselves are untouched.
alter table public.collector_profile
  drop constraint if exists collector_profile_represented_artists_max;
alter table public.collector_profile
  drop column if exists represented_artist_ids;
select exists (
  select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'collector_profile'
    and column_name = 'represented_artist_ids'
) as column_still_there;
