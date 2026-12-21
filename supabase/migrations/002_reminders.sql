-- =====================================================================
-- MyFinance — 002 daily expense reminders (push notifications)
-- Run this whole file once in Supabase → SQL Editor → New query → Run.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Each user's reminder settings (one row per user)
-- ---------------------------------------------------------------------
create table public.reminder_settings (
  user_id              uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  enabled              boolean not null default false,
  timezone             text not null default 'Asia/Phnom_Penh',
  morning_on           boolean not null default true,
  morning_time         time not null default '08:00',
  afternoon_on         boolean not null default true,
  afternoon_time       time not null default '12:30',
  evening_on           boolean not null default true,
  evening_time         time not null default '20:00',
  -- Skip a reminder when an expense was recorded since the previous reminder.
  skip_if_entered      boolean not null default true,
  last_morning_date    date,
  last_afternoon_date  date,
  last_evening_date    date,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (morning_time < afternoon_time and afternoon_time < evening_time)
);
create trigger reminder_settings_updated_at before update on public.reminder_settings
  for each row execute function public.set_updated_at();

create or replace function public.reminder_settings_check_tz()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'Unknown time zone: %', new.timezone using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger reminder_settings_tz before insert or update of timezone on public.reminder_settings
  for each row execute function public.reminder_settings_check_tz();

-- ---------------------------------------------------------------------
-- Devices that may receive notifications (one row per browser/phone)
-- ---------------------------------------------------------------------
create table public.push_subscriptions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint        text not null unique check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  p256dh          text not null check (char_length(p256dh) <= 200),
  auth            text not null check (char_length(auth) <= 100),
  app_url         text check (app_url is null or (app_url like 'https://%' or app_url like 'http://localhost%')),
  device_label    text check (device_label is null or char_length(device_label) <= 120),
  created_at      timestamptz not null default now(),
  last_success_at timestamptz,
  failure_count   integer not null default 0
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- ---------------------------------------------------------------------
-- Server-only key pair for Web Push (created by the send-reminders function).
-- No policies: signed-in users can never read it.
-- ---------------------------------------------------------------------
create table public.push_config (
  id          integer primary key default 1 check (id = 1),
  public_key  text not null,
  private_key text not null,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.reminder_settings  enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.push_config        enable row level security;

create policy "reminder_settings_select_own" on public.reminder_settings for select to authenticated using (user_id = (select auth.uid()));
create policy "reminder_settings_insert_own" on public.reminder_settings for insert to authenticated with check (user_id = (select auth.uid()));
create policy "reminder_settings_update_own" on public.reminder_settings for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "push_subscriptions_select_own" on public.push_subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy "push_subscriptions_insert_own" on public.push_subscriptions for insert to authenticated with check (user_id = (select auth.uid()));
create policy "push_subscriptions_update_own" on public.push_subscriptions for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "push_subscriptions_delete_own" on public.push_subscriptions for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.reminder_settings, public.push_subscriptions, public.push_config from anon;
revoke all on public.push_config from authenticated;
grant select, insert, update on public.reminder_settings to authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
-- The send-reminders function runs as service_role.
grant select, insert, update, delete on public.reminder_settings, public.push_subscriptions, public.push_config to service_role;

-- ---------------------------------------------------------------------
-- Which reminders are due right now?
-- Called every few minutes by the send-reminders function (service role only).
-- Each reminder is "claimed" (its date stored) in the same step, so it is
-- never sent twice, even if the scheduler runs twice.
-- A reminder is sent only between its time and 2 hours after it, so a delayed
-- run never wakes anyone at night.
-- ---------------------------------------------------------------------
create or replace function public.claim_due_reminders(p_now timestamptz default now())
returns table (user_id uuid, slot text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  r       public.reminder_settings%rowtype;
  v_local timestamp;
  v_date  date;
  s       record;
  v_since timestamptz;
  v_entered boolean;
begin
  for r in
    select * from public.reminder_settings rs where rs.enabled for update skip locked
  loop
    v_local := p_now at time zone r.timezone;
    v_date  := v_local::date;

    for s in
      select * from (values
        ('morning',   r.morning_on,   r.morning_time,   r.last_morning_date,   time '00:00'),
        ('afternoon', r.afternoon_on, r.afternoon_time, r.last_afternoon_date, r.morning_time),
        ('evening',   r.evening_on,   r.evening_time,   r.last_evening_date,   r.afternoon_time)
      ) as t(name, is_on, at_time, last_date, since_time)
    loop
      continue when not s.is_on;
      continue when v_local < v_date + s.at_time or v_local >= v_date + s.at_time + interval '2 hours';
      continue when s.last_date is not null and s.last_date >= v_date;

      -- Claim it for today whatever happens next.
      if s.name = 'morning' then
        update public.reminder_settings set last_morning_date = v_date where reminder_settings.user_id = r.user_id;
      elsif s.name = 'afternoon' then
        update public.reminder_settings set last_afternoon_date = v_date where reminder_settings.user_id = r.user_id;
      else
        update public.reminder_settings set last_evening_date = v_date where reminder_settings.user_id = r.user_id;
      end if;

      if r.skip_if_entered then
        v_since := (v_date + s.since_time) at time zone r.timezone;
        select exists (
          select 1 from public.expense_transactions t
           where t.user_id = r.user_id and t.created_at >= v_since
        ) into v_entered;
        continue when v_entered;
      end if;

      user_id := r.user_id;
      slot := s.name;
      return next;
    end loop;
  end loop;
end;
$$;
revoke all on function public.claim_due_reminders(timestamptz) from public, anon, authenticated;
grant execute on function public.claim_due_reminders(timestamptz) to service_role;

-- ---------------------------------------------------------------------
-- Scheduler: call the send-reminders function every 5 minutes.
-- Needs the pg_cron and pg_net extensions (both free on Supabase).
-- ---------------------------------------------------------------------
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
