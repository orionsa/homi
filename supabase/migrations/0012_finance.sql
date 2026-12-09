-- Spec 003, T002: the finance schema (specs/003-money/data-model.md; research
-- R1, R2, R3, R5, R7, R8, R11, R12).
--
-- Fourteen household tables, each set up with platform.enable_household_table
-- (house isolation, audit columns and log, soft delete, no hard delete).
-- Every reference from a finance row to another house row is a composite key
-- on (house_id, id), so a row can never point into another house (R12). A
-- check at commit refuses any expense whose months don't add up (R3).
--
-- Nothing here is visible in the app yet: screens come later, behind the
-- `finance` release switch added at the end.

create schema finance;
grant usage on schema finance to authenticated, service_role;

-- Composite keys from finance to members need (house_id, id) to be unique
-- (decision #61). id is already unique, so this can never fail.
alter table identity.members add constraint members_house_id_id_key unique (house_id, id);

-- A month is stored as the date of its first day (R4).
create domain finance.month as date check (extract(day from value) = 1);

-- An amount someone types: ₪0.01 to ₪9,999,999.99, in agorot (R1, AC-1.3).
create domain finance.typed_amount as bigint check (value between 1 and 999999999);

-- How an expense or bill was paid; optional everywhere (spec clarification).
create domain finance.payment_method as text
  check (value in ('credit_card', 'cash', 'bank_transfer', 'other'));

-- A name as people type it, normalised: trimmed, inner spaces collapsed (R11).
create function finance.is_normalised_name(name text, max_length integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select char_length(name) between 1 and max_length
    and name = regexp_replace(btrim(name), '\s+', ' ', 'g');
$$;

-- ---- Categories, stores, tags ------------------------------------------------

create table finance.categories (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  -- One of the default list's keys; its name is translated in the app.
  default_key text check (default_key in (
    'housing', 'bills', 'supermarket', 'food_out', 'car', 'health', 'kids_education',
    'home_maintenance', 'clothes', 'leisure', 'subscriptions', 'gifts_events', 'loans', 'other')),
  -- The house's own name; null means "the translated default name".
  name text check (name is null or finance.is_normalised_name(name, 30)),
  emoji text not null check (char_length(emoji) between 1 and 16),
  color smallint not null check (color between 1 and 12),
  sort_order integer not null,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  constraint named check (default_key is not null or name is not null)
);

create unique index categories_default_key_once
  on finance.categories (house_id, default_key)
  where deleted_at is null and default_key is not null;
create unique index categories_name_once
  on finance.categories (house_id, lower(name))
  where deleted_at is null and name is not null;

create table finance.stores (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  name text not null check (finance.is_normalised_name(name, 40)),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id)
);

create unique index stores_name_once
  on finance.stores (house_id, lower(name)) where deleted_at is null;

create table finance.tags (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  name text not null check (finance.is_normalised_name(name, 40)),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id)
);

create unique index tags_name_once
  on finance.tags (house_id, lower(name)) where deleted_at is null;

-- ---- Expenses -------------------------------------------------------------------

create table finance.expenses (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  amount finance.typed_amount not null,
  category_id uuid not null,
  is_must boolean not null default true,
  -- The expense's date in the house's calendar.
  paid_on date not null,
  paid_by uuid not null,
  payment_method finance.payment_method,
  description text check (char_length(description) <= 200),
  store_id uuid,
  -- Where it came from (FR-004). Shopping trips and tasks come in later specs.
  source text not null default 'manual' check (source in ('manual', 'recurring', 'shopping', 'task')),
  -- The source's row: for 'recurring', the finance.recurring_periods row. A
  -- plain uuid, because other modules' rows can't be referenced (architecture).
  source_id uuid,
  -- For an expense spread over months: the first month and how many.
  covers_from finance.month,
  covers_months smallint check (covers_months between 1 and 12),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, category_id) references finance.categories (house_id, id),
  foreign key (house_id, paid_by) references identity.members (house_id, id),
  foreign key (house_id, store_id) references finance.stores (house_id, id),
  constraint source_id_unless_manual check ((source = 'manual') = (source_id is null)),
  constraint covers_together check ((covers_from is null) = (covers_months is null))
);

create index expenses_month_list
  on finance.expenses (house_id, paid_on desc) where deleted_at is null;

-- The heart of finance (R2, R3): one row per month an expense counts in.
create table finance.expense_months (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  expense_id uuid not null,
  month finance.month not null,
  -- Zero is possible: one agora over two months is 1 and 0.
  amount bigint not null check (amount >= 0),
  -- This month's share of the expense's refunds.
  refunded bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, expense_id) references finance.expenses (house_id, id),
  constraint refunded_within_month check (refunded >= 0 and refunded <= amount)
);

create unique index expense_months_once
  on finance.expense_months (expense_id, month) where deleted_at is null;
create index expense_months_totals
  on finance.expense_months (house_id, month) where deleted_at is null;

create table finance.expense_for_whom (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  expense_id uuid not null,
  member_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, expense_id) references finance.expenses (house_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id)
);

create unique index expense_for_whom_once
  on finance.expense_for_whom (expense_id, member_id) where deleted_at is null;

create table finance.expense_tags (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  expense_id uuid not null,
  tag_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, expense_id) references finance.expenses (house_id, id),
  foreign key (house_id, tag_id) references finance.tags (house_id, id)
);

create unique index expense_tags_once
  on finance.expense_tags (expense_id, tag_id) where deleted_at is null;
create index expense_tags_by_tag
  on finance.expense_tags (tag_id) where deleted_at is null;

create table finance.refunds (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  expense_id uuid not null,
  amount finance.typed_amount not null,
  -- Shown, never counted by itself: a refund lowers its expense's months (R3).
  received_on date not null,
  description text check (char_length(description) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, expense_id) references finance.expenses (house_id, id)
);

-- ---- Recurring bills (R5, R7) --------------------------------------------------

create table finance.recurring_expenses (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  name text not null check (char_length(btrim(name)) between 1 and 60 and name = btrim(name)),
  frequency text not null check (frequency in ('monthly', 'bimonthly', 'yearly')),
  counting text not null check (counting in ('paid_month', 'spread')),
  spread_side text check (spread_side in ('before', 'from_payment')),
  is_fixed boolean not null,
  -- The first payment date; its day is every payment's day (AC-3.2).
  first_due_on date not null,
  ends_on date,
  -- Set when restored: no unpaid period due before this month (AC-3.10).
  resumes_on finance.month,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  constraint spread_side_when_spread check ((counting = 'spread') = (spread_side is not null)),
  constraint ends_after_start check (ends_on is null or ends_on >= first_due_on)
);

-- A bill's settings from a due month on ("from now on").
create table finance.recurring_expense_versions (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  recurring_expense_id uuid not null,
  effective_from finance.month not null,
  -- Per payment, also for spread bills (R7).
  amount finance.typed_amount not null,
  category_id uuid not null,
  is_must boolean not null,
  payer_id uuid not null,
  payment_method finance.payment_method,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, recurring_expense_id) references finance.recurring_expenses (house_id, id),
  foreign key (house_id, category_id) references finance.categories (house_id, id),
  foreign key (house_id, payer_id) references identity.members (house_id, id)
);

create unique index recurring_expense_versions_once
  on finance.recurring_expense_versions (recurring_expense_id, effective_from)
  where deleted_at is null;

-- Only periods that differ from their bill have a row (R5): paid, changed
-- "just this one", or skipped (soft-deleted).
create table finance.recurring_periods (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  recurring_expense_id uuid not null,
  due_month finance.month not null,
  status text not null check (status in ('expected', 'confirmed')),
  expense_id uuid unique,
  -- "Just this one" changes; null means the bill's.
  amount finance.typed_amount,
  category_id uuid,
  is_must boolean,
  payer_id uuid,
  -- A method, or 'none' for "no method this time"; null means the bill's.
  payment_method text check (payment_method in ('credit_card', 'cash', 'bank_transfer', 'other', 'none')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  -- One row per bill and due month, deleted rows included: a period is
  -- confirmed at most once, even from two phones (R6).
  unique (recurring_expense_id, due_month),
  foreign key (house_id, recurring_expense_id) references finance.recurring_expenses (house_id, id),
  foreign key (house_id, expense_id) references finance.expenses (house_id, id),
  foreign key (house_id, category_id) references finance.categories (house_id, id),
  foreign key (house_id, payer_id) references identity.members (house_id, id),
  constraint expense_when_confirmed check ((status = 'confirmed') = (expense_id is not null))
);

-- ---- Income (R8) ---------------------------------------------------------------

create table finance.incomes (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  name text not null check (char_length(btrim(name)) between 1 and 60 and name = btrim(name)),
  -- null: the household's (child allowance).
  member_id uuid,
  starts_month finance.month not null,
  ends_month finance.month,
  resumes_month finance.month,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id),
  constraint ends_after_start check (ends_month is null or ends_month >= starts_month)
);

create table finance.income_versions (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  income_id uuid not null,
  effective_month finance.month not null,
  -- Per month.
  amount finance.typed_amount not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, income_id) references finance.incomes (house_id, id)
);

create unique index income_versions_once
  on finance.income_versions (income_id, effective_month) where deleted_at is null;

create table finance.income_entries (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  source text not null check (source in ('recurring', 'one_off')),
  income_id uuid,
  member_id uuid,
  month finance.month not null,
  received_on date not null,
  amount finance.typed_amount not null,
  description text check (char_length(description) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  -- One entry per recurring income and month, deleted rows included: the job
  -- never adds a month twice or brings back a deleted one (R8, SC-004).
  -- One-off entries have no income, so they never collide.
  unique (income_id, month),
  foreign key (house_id, income_id) references finance.incomes (house_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id),
  constraint income_when_recurring check ((source = 'recurring') = (income_id is not null)),
  constraint month_of_date check (month = date_trunc('month', received_on::timestamp)::date)
);

create index income_entries_totals
  on finance.income_entries (house_id, month) where deleted_at is null;

-- ---- Household-table conventions ------------------------------------------------

select platform.enable_household_table('finance.categories');
select platform.enable_household_table('finance.stores');
select platform.enable_household_table('finance.tags');
select platform.enable_household_table('finance.expenses');
select platform.enable_household_table('finance.expense_months');
select platform.enable_household_table('finance.expense_for_whom');
select platform.enable_household_table('finance.expense_tags');
select platform.enable_household_table('finance.refunds');
select platform.enable_household_table('finance.recurring_expenses');
select platform.enable_household_table('finance.recurring_expense_versions');
select platform.enable_household_table('finance.recurring_periods');
select platform.enable_household_table('finance.incomes');
select platform.enable_household_table('finance.income_versions');
select platform.enable_household_table('finance.income_entries');

-- ---- Checked at commit: an expense's months add up (R3) ----------------------

-- For every expense touched in the transaction that isn't deleted:
--   * its month rows (not deleted) add up to its amount;
--   * their `refunded` values add up to its refunds (not deleted);
--   * that is at most its amount.
-- (Each month's 0 ≤ refunded ≤ amount is a check on expense_months.)
-- Reads with the owner's rights, so row-level security can't hide a row from
-- the check.
create function finance.check_expense(touched uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  expense record;
  months_total bigint;
  months_refunded bigint;
  refunds_total bigint;
begin
  select e.amount, e.deleted_at into expense from finance.expenses e where e.id = touched;
  if not found or expense.deleted_at is not null then
    return;
  end if;

  select coalesce(sum(m.amount), 0), coalesce(sum(m.refunded), 0)
    into months_total, months_refunded
  from finance.expense_months m
  where m.expense_id = touched and m.deleted_at is null;

  select coalesce(sum(r.amount), 0) into refunds_total
  from finance.refunds r
  where r.expense_id = touched and r.deleted_at is null;

  if months_total <> expense.amount then
    raise exception 'HOMI_EXPENSE_MONTHS: the months of expense % add up to %, not its amount %',
      touched, months_total, expense.amount
      using errcode = 'check_violation';
  end if;
  if refunds_total > expense.amount then
    raise exception 'HOMI_EXPENSE_MONTHS: the refunds of expense % add up to %, more than its amount %',
      touched, refunds_total, expense.amount
      using errcode = 'check_violation';
  end if;
  if months_refunded <> refunds_total then
    raise exception 'HOMI_EXPENSE_MONTHS: the months of expense % show % refunded, not its refunds %',
      touched, months_refunded, refunds_total
      using errcode = 'check_violation';
  end if;
end;
$$;

revoke all on function finance.check_expense(uuid) from public;

-- The trigger: checks the expense a changed row belongs to, and, when a
-- month row or refund was moved to another expense, the one it left too.
create function finance.check_expense_months()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Two branches, because a record's fields are checked as they're read.
  if tg_table_name = 'expenses' then
    perform finance.check_expense(new.id);
  else
    perform finance.check_expense(new.expense_id);
    if tg_op = 'UPDATE' and old.expense_id is distinct from new.expense_id then
      perform finance.check_expense(old.expense_id);
    end if;
  end if;
  return null;
end;
$$;

revoke all on function finance.check_expense_months() from public;

create constraint trigger check_expense_months
  after insert or update on finance.expenses
  deferrable initially deferred
  for each row execute function finance.check_expense_months();
create constraint trigger check_expense_months
  after insert or update on finance.expense_months
  deferrable initially deferred
  for each row execute function finance.check_expense_months();
create constraint trigger check_expense_months
  after insert or update on finance.refunds
  deferrable initially deferred
  for each row execute function finance.check_expense_months();

-- ---- The default categories (R11, AC-7.1) ------------------------------------

-- Adds the 14 default categories to a house, in finance.md's order, unless it
-- already has categories (deleted ones included). Runs with the caller's
-- rights, so row-level security still applies: an app user can only do this
-- for their own house.
create function finance.add_default_categories(house uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from finance.categories c where c.house_id = house) then
    return;
  end if;
  insert into finance.categories (house_id, default_key, emoji, color, sort_order)
  select house, d.default_key, d.emoji, d.color, d.sort_order
  from (values
    ('housing', '🏠', 1, 1),
    ('bills', '💡', 2, 2),
    ('supermarket', '🛒', 3, 3),
    ('food_out', '🍽️', 4, 4),
    ('car', '🚗', 5, 5),
    ('health', '🩺', 6, 6),
    ('kids_education', '🎒', 7, 7),
    ('home_maintenance', '🛠️', 8, 8),
    ('clothes', '👕', 9, 9),
    ('leisure', '🏖️', 10, 10),
    ('subscriptions', '📺', 11, 11),
    ('gifts_events', '🎁', 12, 12),
    ('loans', '🏦', 1, 13),
    ('other', '📦', 2, 14)
  ) as d(default_key, emoji, color, sort_order);
end;
$$;

revoke all on function finance.add_default_categories(uuid) from public;
grant execute on function finance.add_default_categories(uuid) to authenticated, service_role;

-- Every house that exists now gets them, deleted houses included (so a
-- restored house has them too).
select finance.add_default_categories(h.id) from identity.houses h;

-- ---- Setup step "Money basics" (R13) -------------------------------------------

alter table identity.setup_steps drop constraint setup_steps_step_check;
alter table identity.setup_steps
  add constraint setup_steps_step_check check (step in ('you', 'members', 'money'));

drop policy setup_steps_own_or_admin on identity.setup_steps;
create policy setup_steps_own_or_admin on identity.setup_steps
  as restrictive
  for insert to authenticated
  with check (
    (step = 'you' and member_id = platform.current_member_id())
    or (step in ('members', 'money') and identity.is_admin_of(house_id))
  );

-- ---- Release switch -------------------------------------------------------------

insert into platform.release_switches (feature) values ('finance') on conflict do nothing;
