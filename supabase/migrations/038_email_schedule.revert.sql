-- Undo 038: stop the 5-minute sending. Emails then go once a day (Vercel's
-- daily schedule) until 038 is run again.
select cron.unschedule('afc-email-send') where exists (select 1 from cron.job where jobname = 'afc-email-send');
delete from vault.secrets where name = 'afc_email_secret';
select count(*) as jobs_left from cron.job where jobname = 'afc-email-send';
