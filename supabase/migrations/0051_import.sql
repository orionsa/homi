-- Spec 015, T003: importing past months from Google Sheets
-- (specs/015-sheets-import/data-model.md; research R6, R8, R9).
--
-- Three household tables, each set up with platform.enable_household_table
-- (house isolation, audit columns and log, soft delete, no hard delete), and
-- the import's mark on the expenses and income it adds. References inside the
-- house are composite keys on (house_id, id), so a row can never point into
-- another house (decision #61).
--
-- No existing row is rewritten, and the code now in production never writes
-- the new values. Nothing can be imported until the `import` switch is on.

-- ---- Imports --------------------------------------------------------------------

-- One completed import: one month of one spreadsheet. Undoing it is its soft
-- delete; the list still shows it, marked as undone.
create table finance.imports (
  -- Made by the page, so sending the same import twice adds nothing (R6).
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  -- Google's id, to tell apart two spreadsheets of the same name. For display
  -- only: nothing opens a file from here (R12).
  google_file_id text not null check (google_file_id ~ '^[A-Za-z0-9_-]{20,100}$'),
  spreadsheet_name text not null check (char_length(spreadsheet_name) between 1 and 200),
  -- The month the adult chose. Not unique: it can be imported again, or in parts.
  month finance.month not null,
  expense_count integer not null check (expense_count >= 0),
  income_count integer not null check (income_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  constraint rows_in_an_import check (expense_count + income_count between 1 and 1000)
);

create index imports_list on finance.imports (house_id, created_at desc);

-- ---- Remembered answers (R9) ------------------------------------------------------

-- What a table was, found again by its column titles.
create table finance.import_layouts (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  titles text not null check (char_length(titles) between 1 and 2000),
  kind text not null check (kind in ('expenses', 'income', 'skip')),
  -- Which column holds what: {"amount": 3, "category": 1, ...}. Checked with
  -- Zod when written and read.
  columns jsonb not null check (jsonb_typeof(columns) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id)
);

create unique index import_layouts_once
  on finance.import_layouts (house_id, titles) where deleted_at is null;

-- What an old name became: a category, must or nice-to-have, or whose income.
create table finance.import_matches (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  kind text not null check (kind in ('category', 'must', 'income')),
  -- Normalised and in lower case. Empty means "No category".
  old_name text not null
    check (char_length(old_name) <= 200 and old_name = lower(old_name)),
  -- "Don't import", or an income line that wasn't ticked.
  skip boolean not null default false,
  category_id uuid,
  is_must boolean,
  -- For income: null and not skipped means the household's.
  member_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, category_id) references finance.categories (house_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id),
  -- Only the columns that fit the kind are filled.
  constraint columns_fit_the_kind check (
    case kind
      when 'category' then (category_id is null) = skip and is_must is null and member_id is null
      when 'must' then is_must is not null and not skip and category_id is null and member_id is null
      when 'income' then category_id is null and is_must is null and (member_id is null or not skip)
    end
  )
);

create unique index import_matches_once
  on finance.import_matches (house_id, kind, old_name) where deleted_at is null;

-- ---- The import's mark on what it adds -------------------------------------------

-- An expense's source can be an import; source_id is then the import's id.
alter table finance.expenses drop constraint expenses_source_check;
alter table finance.expenses add constraint expenses_source_check
  check (source in ('manual', 'recurring', 'shopping', 'task', 'import'));

-- For undoing an import, and counting what changed since (R8).
create index expenses_by_import
  on finance.expenses (house_id, source_id) where source = 'import';

-- Imported income is ordinary one-off income that knows its import.
alter table finance.income_entries
  add column import_id uuid,
  add constraint income_entries_import_fkey
    foreign key (house_id, import_id) references finance.imports (house_id, id),
  add constraint import_only_one_off check (import_id is null or source = 'one_off');

create index income_entries_by_import
  on finance.income_entries (house_id, import_id) where import_id is not null;

-- ---- Household-table conventions ------------------------------------------------

select platform.enable_household_table('finance.imports');
select platform.enable_household_table('finance.import_layouts');
select platform.enable_household_table('finance.import_matches');
