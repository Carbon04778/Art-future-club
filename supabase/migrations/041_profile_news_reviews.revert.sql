-- Undo 041: removes News and Reviews from listing pages.
-- This DELETES every news post and every review. Export them first if needed.
drop table if exists public.profile_review;
drop table if exists public.profile_news;
drop function if exists private.afc_profile_review_guard();
drop function if exists private.afc_profile_news_touch();
drop function if exists private.afc_email_confirmed();
drop function if exists private.afc_listing_owner(uuid);
select to_regclass('public.profile_news') as news_table, to_regclass('public.profile_review') as review_table;
