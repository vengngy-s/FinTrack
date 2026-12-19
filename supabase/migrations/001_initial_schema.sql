-- =====================================================================
-- MyFinance — 001 initial schema
-- Run this whole file once in Supabase → SQL Editor → New query → Run.
-- It is safe to re-run on an EMPTY project only (it drops nothing).
-- =====================================================================
-- Conventions
--   * Every money column is numeric(14,2) and always USD.
--   * Every user-owned table has user_id → auth.users(id) ON DELETE CASCADE
--     and Row Level Security that only lets the owner (auth.uid()) touch it.
--   * Child rows reference their parent with (id, user_id) composite foreign
--     keys, so a user can never attach a record to another user's category,
--     entry or import batch.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- profiles (one row per auth user, created automatically on sign-up)
-- ---------------------------------------------------------------------
create table public.profiles (
  id                      uuid primary key references auth.users (id) on delete cascade,
  full_name               text not null default '' check (char_length(full_name) <= 120),
  email                   text,
  avatar_url              text check (avatar_url is null or char_length(avatar_url) <= 1000),
  date_format             text not null default 'DD/MM/YYYY'
                          check (date_format in ('DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD')),
  allow_savings_overdraft boolean not null default false,
  -- Opening position for users who start tracking part-way through their history.
  opening_balance         numeric(14,2) not null default 0,
  opening_balance_date    date,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Categories
-- ---------------------------------------------------------------------
create table public.expense_categories (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 50),
  is_active   boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, user_id)
);
create unique index expense_categories_user_name_key
  on public.expense_categories (user_id, lower(btrim(name)));
create trigger expense_categories_updated_at before update on public.expense_categories
  for each row execute function public.set_updated_at();

create table public.income_categories (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 50),
  is_active   boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, user_id)
);
create unique index income_categories_user_name_key
  on public.income_categories (user_id, lower(btrim(name)));
create trigger income_categories_updated_at before update on public.income_categories
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Income
-- ---------------------------------------------------------------------
-- Recurring monthly income (e.g. salary). The app never creates a record
-- from a template without the user confirming it first.
create table public.recurring_incomes (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category_id        uuid not null,
  amount             numeric(14,2) not null check (amount > 0 and amount <= 999999999.99),
  day_of_month       integer not null default 1 check (day_of_month between 1 and 31),
  remark             text check (remark is null or char_length(remark) <= 500),
  start_month        date not null check (extract(day from start_month) = 1),
  last_handled_month date check (last_handled_month is null or extract(day from last_handled_month) = 1),
  is_active          boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, user_id),
  foreign key (category_id, user_id) references public.income_categories (id, user_id)
);
create index recurring_incomes_user_idx on public.recurring_incomes (user_id);
create index recurring_incomes_category_idx on public.recurring_incomes (category_id);
create trigger recurring_incomes_updated_at before update on public.recurring_incomes
  for each row execute function public.set_updated_at();

create table public.income_transactions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  transaction_date date not null check (transaction_date between '1990-01-01' and '2100-12-31'),
  category_id      uuid not null,
  amount           numeric(14,2) not null check (amount > 0 and amount <= 999999999.99),
  remark           text check (remark is null or char_length(remark) <= 500),
  recurring_id     uuid,
  recurring_month  date,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (category_id, user_id) references public.income_categories (id, user_id),
  foreign key (recurring_id, user_id) references public.recurring_incomes (id, user_id)
    on delete set null (recurring_id),
  unique (recurring_id, recurring_month)
);
create index income_transactions_user_date_idx on public.income_transactions (user_id, transaction_date);
create index income_transactions_category_idx on public.income_transactions (category_id);
create trigger income_transactions_updated_at before update on public.income_transactions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Import history (created before expenses because expenses reference it)
-- ---------------------------------------------------------------------
create table public.import_history (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null default auth.uid() references auth.users (id) on delete cascade,
  filename            text not null check (char_length(filename) <= 255),
  sheet_name          text check (sheet_name is null or char_length(sheet_name) <= 255),
  imported_at         timestamptz not null default now(),
  total_rows          integer not null default 0 check (total_rows >= 0),
  successful_rows     integer not null default 0 check (successful_rows >= 0),
  duplicate_rows      integer not null default 0 check (duplicate_rows >= 0),
  duplicates_imported integer not null default 0 check (duplicates_imported >= 0),
  failed_rows         integer not null default 0 check (failed_rows >= 0),
  total_amount        numeric(14,2) not null default 0,
  unique (id, user_id)
);
create index import_history_user_idx on public.import_history (user_id, imported_at desc);

-- ---------------------------------------------------------------------
-- Expenses
--   expense_entries      = one row of the Excel-style wide table
--                          (a date + a remark)
--   expense_transactions = one category amount inside that row
--                          (normalized storage: date, category, amount)
-- ---------------------------------------------------------------------
create table public.expense_entries (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  entry_date       date not null check (entry_date between '1990-01-01' and '2100-12-31'),
  remark           text check (remark is null or char_length(remark) <= 500),
  import_batch_id  uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, user_id),
  foreign key (import_batch_id, user_id) references public.import_history (id, user_id)
    on delete set null (import_batch_id)
);
create index expense_entries_user_date_idx on public.expense_entries (user_id, entry_date);
create index expense_entries_batch_idx on public.expense_entries (import_batch_id);
create trigger expense_entries_updated_at before update on public.expense_entries
  for each row execute function public.set_updated_at();

create table public.expense_transactions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  entry_id         uuid not null,
  transaction_date date not null,
  category_id      uuid not null,
  amount           numeric(14,2) not null check (amount > 0 and amount <= 999999999.99),
  remark           text,
  import_batch_id  uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (entry_id, user_id) references public.expense_entries (id, user_id) on delete cascade,
  -- NO ACTION: a category that is used by any expense can't be deleted (deactivate it instead).
  foreign key (category_id, user_id) references public.expense_categories (id, user_id),
  foreign key (import_batch_id, user_id) references public.import_history (id, user_id)
    on delete set null (import_batch_id),
  unique (entry_id, category_id)
);
create index expense_transactions_user_date_idx on public.expense_transactions (user_id, transaction_date);
create index expense_transactions_category_idx on public.expense_transactions (category_id);
create index expense_transactions_batch_idx on public.expense_transactions (import_batch_id);
create trigger expense_transactions_updated_at before update on public.expense_transactions
  for each row execute function public.set_updated_at();

-- Each category amount always carries its entry's date, remark and batch.
create or replace function public.expense_tx_copy_from_entry()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_entry public.expense_entries%rowtype;
begin
  select * into v_entry from public.expense_entries where id = new.entry_id;
  if found then
    new.transaction_date := v_entry.entry_date;
    new.remark := v_entry.remark;
    new.import_batch_id := v_entry.import_batch_id;
  end if;
  return new;
end;
$$;
create trigger expense_transactions_copy_entry before insert or update on public.expense_transactions
  for each row execute function public.expense_tx_copy_from_entry();

create or replace function public.expense_entry_propagate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.entry_date is distinct from old.entry_date
     or new.remark is distinct from old.remark
     or new.import_batch_id is distinct from old.import_batch_id then
    update public.expense_transactions
       set transaction_date = new.entry_date
     where entry_id = new.id;   -- the copy trigger above refreshes all three fields
  end if;
  return null;
end;
$$;
create trigger expense_entries_propagate after update on public.expense_entries
  for each row execute function public.expense_entry_propagate();

-- An entry with no category amounts left is removed at the end of the transaction.
create or replace function public.expense_entry_cleanup()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  delete from public.expense_entries e
   where e.id = old.entry_id
     and not exists (select 1 from public.expense_transactions t where t.entry_id = old.entry_id);
  return null;
end;
$$;
create constraint trigger expense_transactions_cleanup_entry
  after delete on public.expense_transactions
  deferrable initially deferred
  for each row execute function public.expense_entry_cleanup();

-- ---------------------------------------------------------------------
-- Savings (transfers — never counted as income or expense)
-- ---------------------------------------------------------------------
create table public.savings_transactions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  transaction_date date not null check (transaction_date between '1990-01-01' and '2100-12-31'),
  transaction_type text not null check (transaction_type in ('contribution', 'withdrawal')),
  amount           numeric(14,2) not null check (amount > 0 and amount <= 999999999.99),
  remark           text check (remark is null or char_length(remark) <= 500),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index savings_transactions_user_date_idx on public.savings_transactions (user_id, transaction_date);
create trigger savings_transactions_updated_at before update on public.savings_transactions
  for each row execute function public.set_updated_at();

-- The savings balance at the end of every day must stay >= $0.00,
-- unless the user has turned on "allow savings overdraft".
create or replace function public.check_savings_balance()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_user  uuid := coalesce(new.user_id, old.user_id);
  v_allow boolean;
  v_min   numeric;
  v_day   date;
begin
  -- Rows removed by an account deletion cascade are not checked.
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return null;
  end if;

  select allow_savings_overdraft into v_allow from public.profiles where id = v_user;
  if coalesce(v_allow, false) then
    return null;
  end if;

  select d.transaction_date, d.running into v_day, v_min
    from (
      select transaction_date,
             sum(net) over (order by transaction_date) as running
        from (
          select transaction_date,
                 sum(case when transaction_type = 'contribution' then amount else -amount end) as net
            from public.savings_transactions
           where user_id = v_user
           group by transaction_date
        ) daily
    ) d
   order by d.running asc, d.transaction_date asc
   limit 1;

  if v_min < 0 then
    raise exception 'Savings balance would fall below $0.00 on %. Withdrawals cannot exceed your savings balance.',
      to_char(v_day, 'DD/MM/YYYY')
      using errcode = 'P0001';
  end if;
  return null;
end;
$$;
create constraint trigger savings_balance_check
  after insert or update or delete on public.savings_transactions
  deferrable initially immediate
  for each row execute function public.check_savings_balance();

-- ---------------------------------------------------------------------
-- Budgets
-- ---------------------------------------------------------------------
-- category_id NULL = overall monthly spending limit.
create table public.monthly_budgets (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  year          integer not null check (year between 2000 and 2100),
  month         integer not null check (month between 1 and 12),
  category_id   uuid,
  budget_amount numeric(14,2) not null check (budget_amount >= 0 and budget_amount <= 999999999.99),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  foreign key (category_id, user_id) references public.expense_categories (id, user_id) on delete cascade,
  unique nulls not distinct (user_id, year, month, category_id)
);
create index monthly_budgets_category_idx on public.monthly_budgets (category_id);
create trigger monthly_budgets_updated_at before update on public.monthly_budgets
  for each row execute function public.set_updated_at();

-- Default budgets used to pre-fill a new month.
create table public.default_budgets (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category_id   uuid,
  budget_amount numeric(14,2) not null check (budget_amount >= 0 and budget_amount <= 999999999.99),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  foreign key (category_id, user_id) references public.expense_categories (id, user_id) on delete cascade,
  unique nulls not distinct (user_id, category_id)
);
create index default_budgets_category_idx on public.default_budgets (category_id);
create trigger default_budgets_updated_at before update on public.default_budgets
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- New-user setup: profile + default categories
-- ---------------------------------------------------------------------
create or replace function public.seed_new_user(p_user_id uuid, p_full_name text, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (p_user_id, coalesce(p_full_name, ''), p_email)
  on conflict (id) do nothing;

  insert into public.expense_categories (user_id, name, sort_order)
  select p_user_id, t.name, t.ord::integer
    from unnest(array[
      'Shopping', 'Breakfast', 'Food - Work', 'Food - Outdoor', 'Drink', 'Home Food',
      'Petrol', 'Skin-care', 'Event Registration', 'Parking', 'Utilities',
      'Medicine', 'Subscription', 'Other'
    ]) with ordinality as t(name, ord)
  on conflict do nothing;

  insert into public.income_categories (user_id, name, sort_order)
  values (p_user_id, 'Salary', 1), (p_user_id, 'Other Income', 2)
  on conflict do nothing;
end;
$$;
revoke all on function public.seed_new_user(uuid, text, text) from public, anon, authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.seed_new_user(new.id, new.raw_user_meta_data ->> 'full_name', new.email);
  return new;
end;
$$;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (new.email is distinct from old.email)
  execute function public.handle_user_email_change();

-- Users who signed up before this migration ran.
select public.seed_new_user(u.id, u.raw_user_meta_data ->> 'full_name', u.email)
  from auth.users u
 where not exists (select 1 from public.profiles p where p.id = u.id);

-- ---------------------------------------------------------------------
-- RPCs (all run with the caller's rights, so RLS still applies)
-- ---------------------------------------------------------------------

-- Create or update one wide-table expense row atomically.
-- p_items: [{"category_id": "...", "amount": 12.5}, ...] (amounts > 0 only)
create or replace function public.save_expense_entry(
  p_entry_id   uuid,
  p_entry_date date,
  p_remark     text,
  p_items      jsonb
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_id   uuid;
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if p_entry_date is null then
    raise exception 'Date is required' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Enter at least one amount greater than $0.00' using errcode = '22023';
  end if;

  if p_entry_id is null then
    insert into public.expense_entries (user_id, entry_date, remark)
    values (v_user, p_entry_date, nullif(btrim(p_remark), ''))
    returning id into v_id;
  else
    update public.expense_entries
       set entry_date = p_entry_date, remark = nullif(btrim(p_remark), '')
     where id = p_entry_id and user_id = v_user
    returning id into v_id;
    if v_id is null then
      raise exception 'Expense record not found' using errcode = 'P0002';
    end if;
  end if;

  delete from public.expense_transactions t
   where t.entry_id = v_id
     and not exists (
       select 1 from jsonb_array_elements(p_items) e
        where (e ->> 'category_id')::uuid = t.category_id
     );

  insert into public.expense_transactions (user_id, entry_id, transaction_date, category_id, amount)
  select v_user, v_id, p_entry_date, (e ->> 'category_id')::uuid, (e ->> 'amount')::numeric
    from jsonb_array_elements(p_items) e
  on conflict (entry_id, category_id) do update set amount = excluded.amount;

  return v_id;
end;
$$;

-- Import a batch of wide-table rows from Excel in ONE transaction:
-- either every row is saved, or none is.
-- p_entries: [{"date": "2026-12-01", "remark": "...", "items": [{"category_id": "...", "amount": 2}]}]
create or replace function public.import_expense_batch(
  p_filename            text,
  p_sheet_name          text,
  p_total_rows          integer,
  p_duplicate_rows      integer,
  p_duplicates_imported integer,
  p_failed_rows         integer,
  p_entries             jsonb
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_user     uuid := auth.uid();
  v_batch    uuid;
  v_entry    jsonb;
  v_entry_id uuid;
  v_count    integer := 0;
  v_total    numeric(14,2);
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if p_entries is null or jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) = 0 then
    raise exception 'Nothing to import' using errcode = '22023';
  end if;

  insert into public.import_history
    (user_id, filename, sheet_name, total_rows, duplicate_rows, duplicates_imported, failed_rows)
  values
    (v_user, left(p_filename, 255), left(p_sheet_name, 255), coalesce(p_total_rows, 0),
     coalesce(p_duplicate_rows, 0), coalesce(p_duplicates_imported, 0), coalesce(p_failed_rows, 0))
  returning id into v_batch;

  for v_entry in select value from jsonb_array_elements(p_entries) loop
    if jsonb_typeof(v_entry -> 'items') <> 'array' or jsonb_array_length(v_entry -> 'items') = 0 then
      raise exception 'Row dated % has no amounts', v_entry ->> 'date' using errcode = '22023';
    end if;

    insert into public.expense_entries (user_id, entry_date, remark, import_batch_id)
    values (v_user, (v_entry ->> 'date')::date, nullif(btrim(v_entry ->> 'remark'), ''), v_batch)
    returning id into v_entry_id;

    insert into public.expense_transactions (user_id, entry_id, transaction_date, category_id, amount)
    select v_user, v_entry_id, (v_entry ->> 'date')::date, (i ->> 'category_id')::uuid, (i ->> 'amount')::numeric
      from jsonb_array_elements(v_entry -> 'items') i;

    v_count := v_count + 1;
  end loop;

  select coalesce(sum(amount), 0) into v_total
    from public.expense_transactions where import_batch_id = v_batch;

  update public.import_history
     set successful_rows = v_count, total_amount = v_total
   where id = v_batch;

  return v_batch;
end;
$$;

-- Remove every expense that came from one import, plus its history row.
create or replace function public.undo_import(p_batch_id uuid)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_count integer;
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  delete from public.expense_entries where import_batch_id = p_batch_id and user_id = v_user;
  get diagnostics v_count = row_count;
  delete from public.import_history where id = p_batch_id and user_id = v_user;
  return v_count;
end;
$$;

-- Permanently delete the caller's own account and ALL of their data.
-- SECURITY DEFINER is needed to delete from auth.users; it can only ever
-- delete the row whose id equals the caller's own auth.uid().
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  delete from auth.users where id = v_user;
end;
$$;

revoke all on function public.save_expense_entry(uuid, date, text, jsonb) from public, anon;
revoke all on function public.import_expense_batch(text, text, integer, integer, integer, integer, jsonb) from public, anon;
revoke all on function public.undo_import(uuid) from public, anon;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.save_expense_entry(uuid, date, text, jsonb) to authenticated;
grant execute on function public.import_expense_batch(text, text, integer, integer, integer, integer, jsonb) to authenticated;
grant execute on function public.undo_import(uuid) to authenticated;
grant execute on function public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------------
-- Unified transaction history (runs with the caller's RLS)
-- ---------------------------------------------------------------------
create view public.v_transactions
with (security_invoker = true)
as
  select i.id, i.user_id, i.transaction_date, 'income'::text as kind,
         c.name as category, i.category_id, i.amount, i.remark,
         null::uuid as entry_id, i.created_at
    from public.income_transactions i
    join public.income_categories c on c.id = i.category_id
  union all
  select e.id, e.user_id, e.transaction_date, 'expense'::text,
         c.name, e.category_id, e.amount, e.remark,
         e.entry_id, e.created_at
    from public.expense_transactions e
    join public.expense_categories c on c.id = e.category_id
  union all
  select s.id, s.user_id, s.transaction_date,
         case when s.transaction_type = 'contribution' then 'savings_contribution' else 'savings_withdrawal' end,
         'Savings', null::uuid, s.amount, s.remark,
         null::uuid, s.created_at
    from public.savings_transactions s;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles             enable row level security;
alter table public.expense_categories   enable row level security;
alter table public.income_categories    enable row level security;
alter table public.recurring_incomes    enable row level security;
alter table public.income_transactions  enable row level security;
alter table public.import_history       enable row level security;
alter table public.expense_entries      enable row level security;
alter table public.expense_transactions enable row level security;
alter table public.savings_transactions enable row level security;
alter table public.monthly_budgets      enable row level security;
alter table public.default_budgets      enable row level security;

-- profiles: read and update your own row only (rows are created by the sign-up
-- trigger and removed when the account is deleted).
create policy "profiles_select_own" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Every other table: full CRUD on your own rows only.
do $$
declare
  t text;
begin
  foreach t in array array[
    'expense_categories', 'income_categories', 'recurring_incomes', 'income_transactions',
    'import_history', 'expense_entries', 'expense_transactions', 'savings_transactions',
    'monthly_budgets', 'default_budgets'
  ] loop
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))',
                   t || '_select_own', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))',
                   t || '_insert_own', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
                   t || '_update_own', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))',
                   t || '_delete_own', t);
  end loop;
end;
$$;

-- Table privileges: signed-in users only; anonymous visitors get nothing.
revoke all on all tables in schema public from anon;
grant select, update on public.profiles to authenticated;
revoke insert, delete on public.profiles from authenticated;
grant select, insert, update, delete on
  public.expense_categories, public.income_categories, public.recurring_incomes,
  public.income_transactions, public.import_history, public.expense_entries,
  public.expense_transactions, public.savings_transactions,
  public.monthly_budgets, public.default_budgets
  to authenticated;
grant select on public.v_transactions to authenticated;
