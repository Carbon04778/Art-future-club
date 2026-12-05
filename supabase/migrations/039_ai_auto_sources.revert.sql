-- Undo 039: galleries are no longer added to the AI events list automatically.
-- Galleries already on the list stay on it.
drop trigger if exists afc_ai_auto_source on public.collector_profile;
drop function if exists private.afc_ai_auto_source();
drop function if exists private.afc_is_social(text);
drop function if exists private.afc_site_key(text);

select exists (select 1 from pg_trigger where tgname = 'afc_ai_auto_source') as auto_add_on;
