-- Spec 005, T002 (after review): tighter rules for the shopping schema.
--
-- In its own file because 0014 was already applied to the test database
-- (homi-test) by its pull request, and an applied migration is never edited.

-- ---- An item can't slip onto a trip while it's being finished (AC-2.9) ------------

-- The trip row is read with a share lock, so adding, changing or checking an
-- item waits for a finish in progress (which updates, and so locks, the
-- trip), and then sees it finished. Without the lock both could commit.
create or replace function shopping.keep_finished_trip_items()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  finished timestamptz;
begin
  select t.finished_at into finished from shopping.trips t where t.id = new.trip_id for share;
  if finished is null and tg_op = 'UPDATE' and old.trip_id is distinct from new.trip_id then
    select t.finished_at into finished from shopping.trips t where t.id = old.trip_id for share;
  end if;
  if finished is not null then
    raise exception 'HOMI_TRIP_FINISHED: the items of a finished trip can''t change'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- ---- Nobody is still "going" on a finished trip (research R8) ---------------------

alter table shopping.trips
  add constraint not_going_when_finished check (finished_at is null or going_by is null);

-- ---- A list's kind and "Supermarket" never change (AC-3.6, research R6) ------------

-- Otherwise the Supermarket list could be deleted in two steps: first made an
-- ordinary list, then deleted.
create function shopping.keep_list_kind()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.kind, new.is_main) is distinct from (old.kind, old.is_main) then
    raise exception 'HOMI_LIST_KIND: a list''s kind and whether it''s the Supermarket list never change'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function shopping.keep_list_kind() from public;

create trigger keep_list_kind
  before update on shopping.lists
  for each row execute function shopping.keep_list_kind();

-- ---- Regular items belong to recurring lists (data-model.md) -----------------------

create function shopping.regular_items_on_recurring_lists()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- A list the caller can't see (another house's) is left to row-level
  -- security and the composite key, which refuse it with their own error.
  if exists (
    select 1 from shopping.lists l where l.id = new.list_id and l.kind <> 'recurring'
  ) then
    raise exception 'HOMI_LIST_KIND: regular items belong to recurring lists'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function shopping.regular_items_on_recurring_lists() from public;

create trigger regular_items_on_recurring_lists
  before insert or update of list_id on shopping.regular_items
  for each row execute function shopping.regular_items_on_recurring_lists();

-- ---- Length limits count every character (AC-1.4) -----------------------------------

-- 0014 counted the trimmed text, so a long run of spaces passed. Quantities
-- and notes are stored trimmed, like names.
alter domain shopping.quantity drop constraint quantity_check;
alter domain shopping.quantity
  add constraint quantity_check check (char_length(value) between 1 and 20 and value = btrim(value));

alter table shopping.trip_items drop constraint trip_items_note_check;
alter table shopping.trip_items
  add constraint trip_items_note_check
  check (note is null or (char_length(note) between 1 and 100 and note = btrim(note)));

-- ---- Two first calls at once add one Supermarket list (research R6) -----------------

create or replace function shopping.add_main_list(house uuid, category uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  list uuid;
begin
  insert into shopping.lists (house_id, kind, is_main, category_id)
  values (house, 'recurring', true, category)
  on conflict (house_id) where is_main do nothing
  returning id into list;
  -- Null when the house already had one: nothing to add.
  if list is not null then
    insert into shopping.trips (house_id, list_id) values (house, list);
  end if;
end;
$$;
