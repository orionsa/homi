-- Spec 009, T001: monthly budgets and the record of budget alerts sent
-- (specs/009-finance-dashboard/data-model.md; research R1, R2, R11).
--
-- Two household tables, each set up with platform.enable_household_table
-- (house isolation, audit columns and log, soft delete, no hard delete), and
-- the `dashboard` release switch, off. References to categories are
-- composite keys on (house_id, id), so a row can never point into another
-- house (decision #61).
--
-- Nothing here is visible in the app yet: screens come later, behind the
-- `dashboard` release switch.

-- ---- Budgets (R1) ----------------------------------------------------------------

-- One row per category per month in which its budget started or changed. The
-- budget for month M is the row with the latest starts_on on or before M; a
-- null amount means "no budget from this month on".
create table finance.budgets (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  category_id uuid not null,
  starts_on finance.month not null,
  -- Agorot. Null: no budget from this month on. Otherwise ₪0.01 to the
  -- largest amount a person can type, the same as an expense's.
  amount finance.typed_amount,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, category_id) references finance.categories (house_id, id)
);

-- One live row per category and month. Also serves "the latest row on or
-- before a month".
create unique index budgets_once
  on finance.budgets (house_id, category_id, starts_on) where deleted_at is null;

-- ---- Budget alerts sent (R2) ----------------------------------------------------

-- That a category's 80% or 100% alert went out for a month. Rows are only
-- added; the unique index is what makes "never twice" hold, even when two
-- changes save at the same moment (R3).
create table finance.budget_alerts_sent (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  category_id uuid not null,
  month finance.month not null,
  threshold smallint not null check (threshold in (80, 100)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, category_id) references finance.categories (house_id, id)
);

create unique index budget_alerts_sent_once
  on finance.budget_alerts_sent (house_id, category_id, month, threshold);

-- ---- Household-table conventions ------------------------------------------------

select platform.enable_household_table('finance.budgets');
select platform.enable_household_table('finance.budget_alerts_sent');

-- ---- Release switch (R11) ---------------------------------------------------------

insert into platform.release_switches (feature) values ('dashboard') on conflict do nothing;
