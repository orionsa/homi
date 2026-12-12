-- Spec 005, T002: the shopping schema (specs/005-shopping/data-model.md;
-- research R1, R3, R4, R6, R8, R9).
--
-- Four household tables, each set up with platform.enable_household_table
-- (house isolation, audit columns and log, soft delete, no hard delete):
-- lists, their regular items, trips (a list's current list until it's
-- finished, then an entry in history) and the items on each trip. Every
-- reference to another house row is a composite key on (house_id, id), so a
-- row can never point into another house (decision #61).
--
-- Ids from money (a list's category, a trip's store, category and expenses)
-- are plain uuids: shopping never reads finance's tables, and finance's
-- public functions check those ids (architecture, module boundaries).
--
-- Live updates (the broadcast trigger and the policy on realtime.messages)
-- come in their own migration, with the test that proves them (T003).
--
-- Nothing here is visible in the app yet: screens come later, behind the
-- `shopping` release switch added at the end.

create schema shopping;
grant usage on schema shopping to authenticated, service_role;

-- A name as people type it, normalised: trimmed, inner spaces collapsed
-- (research R3). The same rule as src/modules/shopping/names.ts.
create function shopping.is_normalised_name(name text, max_length integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select char_length(name) between 1 and max_length
    and name = regexp_replace(btrim(name), '\s+', ' ', 'g');
$$;

-- An item's type: the 12 fixed groups of AC-3.3. Their order and translated
-- names live in src/modules/shopping/groups.ts and the messages.
create domain shopping.group_key as text check (value in (
  'produce', 'dairy', 'bakery', 'meat_fish', 'pantry', 'frozen', 'drinks',
  'snacks', 'cleaning', 'personal_care', 'baby', 'other'));

-- An amount from a receipt: ₪0 to ₪9,999,999.99, in agorot (AC-2.4; 0 allowed).
create domain shopping.receipt_amount as bigint check (value between 0 and 999999999);

-- A quantity ("2", "1 kg"): free text, 1–20 characters (AC-1.4).
create domain shopping.quantity as text check (char_length(btrim(value)) between 1 and 20);

-- ---- Lists ----------------------------------------------------------------------

create table shopping.lists (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  kind text not null check (kind in ('recurring', 'quick')),
  -- The Supermarket list: at most one per house, never deleted (AC-3.6).
  is_main boolean not null default false,
  -- Null on the main list means "the translated Supermarket name"; on a quick
  -- list, "Quick list" and its date (AC-4.1).
  name text check (name is null or shopping.is_normalised_name(name, 40)),
  -- Lowercase name, for "unique ignoring case and spaces" (research R3).
  name_key text generated always as (lower(name)) stored,
  -- A finance.categories id; recurring lists only (research R6).
  category_id uuid,
  sort_order integer not null default 0,
  -- Set when a quick list's trip is finished (research R7).
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  constraint main_is_recurring check (not is_main or kind = 'recurring'),
  constraint main_is_never_deleted check (not (is_main and deleted_at is not null)),
  constraint recurring_has_name check (kind = 'quick' or is_main or name is not null),
  constraint category_only_recurring check (kind = 'recurring' or category_id is null),
  constraint archived_only_quick check (kind = 'quick' or archived_at is null)
);

create unique index lists_one_main
  on shopping.lists (house_id) where is_main;
create unique index lists_name_once
  on shopping.lists (house_id, name_key)
  where deleted_at is null and archived_at is null and name_key is not null;

-- ---- Regular items --------------------------------------------------------------

create table shopping.regular_items (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  list_id uuid not null,
  name text not null check (shopping.is_normalised_name(name, 60)),
  name_key text generated always as (lower(name)) stored,
  group_key shopping.group_key not null,
  default_quantity shopping.quantity,
  is_not_must boolean not null default false,
  -- Order inside the group.
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, list_id) references shopping.lists (house_id, id)
);

create unique index regular_items_name_once
  on shopping.regular_items (list_id, name_key) where deleted_at is null;

-- ---- Trips ----------------------------------------------------------------------

create table shopping.trips (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  list_id uuid not null,
  started_at timestamptz not null default now(),
  -- Finishing (research R4): set together, once.
  finished_at timestamptz,
  finished_by uuid,
  -- A finance.stores id.
  store_id uuid,
  -- The finance.categories id its expenses went to.
  category_id uuid,
  -- As typed at finish; the screens show money's current amounts (research R5).
  must_amount shopping.receipt_amount,
  not_must_amount shopping.receipt_amount,
  -- The finance.expenses created; null for an amount of 0.
  must_expense_id uuid,
  not_must_expense_id uuid,
  -- "I'm going shopping" (research R8): set together; cleared on finish.
  going_by uuid,
  going_since timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, list_id) references shopping.lists (house_id, id),
  foreign key (house_id, finished_by) references identity.members (house_id, id),
  foreign key (house_id, going_by) references identity.members (house_id, id),
  constraint finished_together check (
    (finished_at is null and finished_by is null and store_id is null
      and must_amount is null and not_must_amount is null)
    or (finished_at is not null and finished_by is not null and store_id is not null
      and must_amount is not null and not_must_amount is not null)),
  constraint going_together check ((going_by is null) = (going_since is null))
);

-- One current list per list (FR-003).
create unique index trips_one_current
  on shopping.trips (list_id) where finished_at is null and deleted_at is null;
-- History, newest first (AC-5.1).
create index trips_history
  on shopping.trips (house_id, finished_at desc) where finished_at is not null;

-- ---- Trip items -----------------------------------------------------------------

create table shopping.trip_items (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  trip_id uuid not null,
  name text not null check (shopping.is_normalised_name(name, 60)),
  name_key text generated always as (lower(name)) stored,
  group_key shopping.group_key not null,
  quantity shopping.quantity,
  note text check (note is null or char_length(btrim(note)) between 1 and 100),
  is_not_must boolean not null default false,
  -- The regular item it came from, if any.
  regular_item_id uuid,
  carried_over boolean not null default false,
  -- Checked in shopping mode (AC-2.2): set and cleared together.
  checked_at timestamptz,
  checked_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, trip_id) references shopping.trips (house_id, id),
  foreign key (house_id, regular_item_id) references shopping.regular_items (house_id, id),
  foreign key (house_id, checked_by) references identity.members (house_id, id),
  constraint checked_together check ((checked_at is null) = (checked_by is null))
);

-- The same name once per trip (AC-1.8): two adults adding "milk" at the same
-- moment get one item (research R3).
create unique index trip_items_name_once
  on shopping.trip_items (trip_id, name_key) where deleted_at is null;
-- Suggestions from the house's past items (research R3).
create index trip_items_suggestions on shopping.trip_items (house_id, name_key);

select platform.enable_household_table('shopping.lists');
select platform.enable_household_table('shopping.regular_items');
select platform.enable_household_table('shopping.trips');
select platform.enable_household_table('shopping.trip_items');

-- ---- A finished trip can't change (AC-2.9) ------------------------------------

-- Its finish fields, and whether someone is going, stay as they were when it
-- was finished. Other columns (soft delete with a deleted list, audit) may
-- still change.
create function shopping.keep_finished_trip()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.finished_at is not null and (
    new.finished_at, new.finished_by, new.store_id, new.category_id,
    new.must_amount, new.not_must_amount, new.must_expense_id, new.not_must_expense_id,
    new.going_by, new.going_since, new.list_id
  ) is distinct from (
    old.finished_at, old.finished_by, old.store_id, old.category_id,
    old.must_amount, old.not_must_amount, old.must_expense_id, old.not_must_expense_id,
    old.going_by, old.going_since, old.list_id
  ) then
    raise exception 'HOMI_TRIP_FINISHED: trip % is already finished', old.id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function shopping.keep_finished_trip() from public;

create trigger keep_finished_trip
  before update on shopping.trips
  for each row execute function shopping.keep_finished_trip();

-- Items can't be added to a finished trip or changed on it.
create function shopping.keep_finished_trip_items()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from shopping.trips t
    where t.id = new.trip_id and t.finished_at is not null
  ) or (tg_op = 'UPDATE' and exists (
    select 1 from shopping.trips t
    where t.id = old.trip_id and t.finished_at is not null
  )) then
    raise exception 'HOMI_TRIP_FINISHED: the items of a finished trip can''t change'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function shopping.keep_finished_trip_items() from public;

create trigger keep_finished_trip_items
  before insert or update on shopping.trip_items
  for each row execute function shopping.keep_finished_trip_items();

-- ---- The Supermarket list (research R6, AC-3.7) --------------------------------

-- Adds a house's Supermarket list and its first, empty trip, unless the house
-- already has one. The category is money's `supermarket` category, passed in
-- by the caller (shopping doesn't read finance's tables), or null. Runs with
-- the caller's rights, so row-level security still applies: an app user can
-- only do this for their own house.
create function shopping.add_main_list(house uuid, category uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  list uuid;
begin
  if exists (select 1 from shopping.lists l where l.house_id = house and l.is_main) then
    return;
  end if;
  insert into shopping.lists (house_id, kind, is_main, category_id)
  values (house, 'recurring', true, category)
  returning id into list;
  insert into shopping.trips (house_id, list_id) values (house, list);
end;
$$;

revoke all on function shopping.add_main_list(uuid, uuid) from public;
grant execute on function shopping.add_main_list(uuid, uuid) to authenticated, service_role;

-- Every house that exists now gets one, deleted houses included (so a
-- restored house has it too), with its Supermarket category if it has one.
select shopping.add_main_list(h.id, (
  select c.id from finance.categories c
  where c.house_id = h.id and c.default_key = 'supermarket' and c.deleted_at is null
))
from identity.houses h;

-- ---- Setup step "Shopping" (research R9) -----------------------------------------

alter table identity.setup_steps drop constraint setup_steps_step_check;
alter table identity.setup_steps
  add constraint setup_steps_step_check check (step in ('you', 'members', 'money', 'shopping'));

drop policy setup_steps_own_or_admin on identity.setup_steps;
create policy setup_steps_own_or_admin on identity.setup_steps
  as restrictive
  for insert to authenticated
  with check (
    (step = 'you' and member_id = platform.current_member_id())
    or (step in ('members', 'money', 'shopping') and identity.is_admin_of(house_id))
  );

-- ---- Release switch -------------------------------------------------------------

insert into platform.release_switches (feature) values ('shopping') on conflict do nothing;
