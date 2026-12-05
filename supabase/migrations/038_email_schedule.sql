-- ===========================================================================
-- 038 — send the email outbox every 5 minutes (Batch F). LIVE ONLY.
-- Run after 037, and only once the email service is set up in Vercel.
-- Undo: 038_email_schedule.revert.sql
-- ===========================================================================
--
-- Every 5 minutes the database asks the site to send what is due
-- (POST https://www.artfutureclub.com/api/email-send). Messages and inquiries
-- then arrive within minutes instead of the next day.
--
-- BEFORE RUNNING: on the line marked >>> below, replace the words between the
-- quotes with the same long random value saved in Vercel as EMAIL_SECRET
-- (one place only; "replace all" is also safe). It is kept in Supabase's
-- encrypted vault, not in this table or the site.
--
-- Refuses to run on the TEST project: TEST must never trigger live emails.
-- ===========================================================================

do $$ begin
  if coalesce((select name from private.afc_environment limit 1), '') <> 'live' then
    raise exception 'WRONG PROJECT: 038 is for LIVE only.';
  end if;
end $$;

create extension if not exists pg_net;
create extension if not exists pg_cron;

-- The secret, replaced if it was saved before.
do $$
declare
  email_key text := 'PASTE_EMAIL_SECRET_HERE';   -- >>> put the EMAIL_SECRET value here
begin
  -- Written so that "replace all" cannot also rewrite this check.
  -- (Named email_key: vault.secrets has its own column called "secret".)
  if email_key = 'PASTE_' || 'EMAIL_SECRET_HERE' or length(trim(email_key)) < 20 then
    raise exception 'Put the EMAIL_SECRET value (at least 20 characters) on the line marked >>> first. Nothing was changed.';
  end if;
  perform vault.update_secret(s.id, trim(email_key)) from vault.secrets s where s.name = 'afc_email_secret';
  if not found then perform vault.create_secret(trim(email_key), 'afc_email_secret'); end if;
end $$;

select cron.unschedule('afc-email-send') where exists (select 1 from cron.job where jobname = 'afc-email-send');
select cron.schedule('afc-email-send', '*/5 * * * *', $job$
  -- Only when something is due, so a quiet day makes no calls at all.
  select net.http_post(
    url := 'https://www.artfutureclub.com/api/email-send',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'afc_email_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000)
  where exists (select 1 from public.email_outbox where status = 'queued' and send_after <= now())
    and (select enabled from public.email_settings);
$job$);

-- Check
select jobname, schedule, active from cron.job where jobname = 'afc-email-send';
