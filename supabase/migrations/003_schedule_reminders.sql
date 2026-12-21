-- =====================================================================
-- MyFinance — 003 run the reminder sender every 5 minutes
-- Run this AFTER you have created the "send-reminders" Edge Function.
-- Safe to run again (it replaces the old schedule).
-- =====================================================================
select cron.unschedule(jobid) from cron.job where jobname = 'myfinance-reminders';

select cron.schedule(
  'myfinance-reminders',
  '*/5 * * * *',
  $$
  select net.http_post(
    url     := 'https://iuxiaspcxbrspxcsjfri.supabase.co/functions/v1/send-reminders',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body    := '{"action": "run"}'::jsonb
  );
  $$
);
