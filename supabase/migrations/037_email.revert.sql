-- Undo 037. Deploy the previous site code first. Removes the email outbox
-- (including its record of what was sent), preferences and settings.
begin;
drop trigger if exists trg_email_profile_new on public.profiles;
drop trigger if exists trg_email_message on public.message;
drop trigger if exists trg_email_inquiry on public.inquiry;
drop trigger if exists trg_email_artist_status on public.artist_profile;
drop trigger if exists trg_email_collector_status on public.collector_profile;
drop trigger if exists trg_email_switch on public.profile_switch_request;
drop trigger if exists trg_email_subscribe on public.newsletter_subscriber;
drop trigger if exists trg_email_ai_draft on public.ai_event_draft;
drop function if exists public.email_on_profile_new();
drop function if exists public.email_on_message();
drop function if exists public.email_on_inquiry();
drop function if exists public.email_on_profile_status();
drop function if exists public.email_on_switch();
drop function if exists public.email_on_subscribe();
drop function if exists public.email_on_ai_draft();
drop function if exists public.email_enqueue(text, uuid, text, text, jsonb, interval, boolean);
drop table if exists public.email_outbox;
drop table if exists public.email_preference;
drop table if exists public.email_settings;
notify pgrst, 'reload schema';
commit;
