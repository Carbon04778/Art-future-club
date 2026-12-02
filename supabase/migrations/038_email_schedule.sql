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
-- BEFORE RUNNING: replace PASTE_EMAIL_SECRET_HERE below with the same long
-- random value saved in Vercel as EMAIL_SECRET. It is kept in Supabase's
-- encrypted vault, not in this table or the site.
--
-- Refuses to run on the TEST project: TEST must never trigger live emails.
-- ===========================================================================

do $$ begin
  if coalesce((select name from private.afc_environment limit 1), '') <> 'live' then
    raise exception 'WRONG PROJECT: 038 is for LIVE only.';
  end if;
  if 'PASTE_EMAIL_SECRET_HERE' = 'PASTE_EMAIL_SECRET_HERE' then
    raise exception 'Replace PASTE_EMAIL_SECRET_HERE with the EMAIL_SECRET value first.';
  end if;
end $$;

create extension if not exists pg_net;
create extension if not exists pg_cron;

-- The secret, replaced if it was saved before.
do $$ begin
  perform vault.update_secret(id, 'PASTE_EMAIL_SECRET_HERE') from vault.secrets where name = 'afc_email_secret';
  if not found then perform vault.create_secret('PASTE_EMAIL_SECRET_HERE', 'afc_email_secret'); end if;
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
