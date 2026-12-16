-- Spec 007, T016: photos on tasks and events (specs/007-tasks-events/data-model.md
-- "tasks.task_photos and tasks.event_photos", "Storage"; research R8).
--
-- Two household tables, one row per photo, and two new path shapes in the
-- existing private `photos` bucket (migration 0010):
--   <house id>/tasks/<task id>/<random id>.<webp|jpg>
--   <house id>/events/<event id>/<random id>.<webp|jpg>
-- The tasks module has its own path functions and storage rules, next to
-- identity's, so neither module touches the other's schema.
--
-- At most 10 photos that aren't deleted on one task or event (AC-7.3).
-- Removing a photo is a soft delete; the file stays, as every photo in Homi
-- does (architecture.md, "Files").

-- ---- Tables ----------------------------------------------------------------------------

create table tasks.task_photos (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  task_id uuid not null,
  path text not null unique,
  -- Bytes; the bucket refuses anything over 300 KB too.
  size integer not null check (size between 1 and 307200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, task_id) references tasks.tasks (house_id, id),
  -- The file is stored under this very task of this very house.
  constraint path_of_this_task check (
    path ~ ('^' || house_id || '/tasks/' || task_id
            || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$'))
);

create index task_photos_by_task on tasks.task_photos (task_id, created_at);

create table tasks.event_photos (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  event_id uuid not null,
  path text not null unique,
  size integer not null check (size between 1 and 307200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, event_id) references tasks.events (house_id, id),
  constraint path_of_this_event check (
    path ~ ('^' || house_id || '/events/' || event_id
            || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$'))
);

create index event_photos_by_event on tasks.event_photos (event_id, created_at);

select platform.enable_household_table('tasks.task_photos');
select platform.enable_household_table('tasks.event_photos');

-- ---- At most 10 photos on one task or event (AC-7.3) ------------------------------------

-- Refuses a photo that would be the 11th not deleted, when it's added or
-- brought back with "Undo". Two photos added at the same moment wait for
-- each other, so both can't slip in as the 10th.
create function tasks.refuse_eleventh_photo()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  parent uuid;
  existing integer;
begin
  if new.deleted_at is not null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.deleted_at is null then
    return new;
  end if;
  if tg_table_name = 'task_photos' then
    parent := new.task_id;
    perform pg_advisory_xact_lock(hashtextextended('task_photos:' || parent, 0));
    select count(*) into existing from tasks.task_photos
      where task_id = parent and deleted_at is null and id <> new.id;
  else
    parent := new.event_id;
    perform pg_advisory_xact_lock(hashtextextended('event_photos:' || parent, 0));
    select count(*) into existing from tasks.event_photos
      where event_id = parent and deleted_at is null and id <> new.id;
  end if;
  if existing >= 10 then
    raise exception 'At most 10 photos on one task or event.'
      using errcode = 'check_violation', constraint = 'photos_at_most_ten';
  end if;
  return new;
end;
$$;

create trigger refuse_eleventh_photo
  before insert or update of deleted_at on tasks.task_photos
  for each row execute function tasks.refuse_eleventh_photo();
create trigger refuse_eleventh_photo
  before insert or update of deleted_at on tasks.event_photos
  for each row execute function tasks.refuse_eleventh_photo();

-- ---- Reading a path ---------------------------------------------------------------------

-- The house of a tasks or events photo path, or null if the path isn't one.
create function tasks.photo_house(object_name text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
declare
  parts text[] := string_to_array(object_name, '/');
  uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  file_pattern constant text :=
    '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$';
begin
  if cardinality(parts) = 4
     and parts[1] ~ uuid_pattern
     and parts[2] in ('tasks', 'events')
     and parts[3] ~ uuid_pattern
     and parts[4] ~ file_pattern then
    return parts[1]::uuid;
  end if;
  return null;
end;
$$;

-- Members of the photo's house may see it.
create function tasks.may_read_photo(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(platform.is_member_of(tasks.photo_house(object_name)), false);
$$;

-- A member of the house uploads a photo of one of its tasks or events, while
-- that task or event exists and isn't deleted.
create function tasks.may_upload_photo(object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  house uuid := tasks.photo_house(object_name);
  parts text[] := string_to_array(object_name, '/');
begin
  if house is null or not platform.is_member_of(house) then
    return false;
  end if;
  if parts[2] = 'tasks' then
    return exists (
      select 1 from tasks.tasks t
      where t.id = parts[3]::uuid and t.house_id = house and t.deleted_at is null);
  end if;
  return exists (
    select 1 from tasks.events e
    where e.id = parts[3]::uuid and e.house_id = house and e.deleted_at is null);
end;
$$;

revoke all on function tasks.refuse_eleventh_photo() from public;
revoke all on function tasks.photo_house(text) from public;
revoke all on function tasks.may_read_photo(text) from public;
revoke all on function tasks.may_upload_photo(text) from public;
grant execute on function tasks.photo_house(text) to authenticated;
grant execute on function tasks.may_read_photo(text) to authenticated;
grant execute on function tasks.may_upload_photo(text) to authenticated;

-- ---- Storage rules for the bucket ---------------------------------------------------------

create policy photos_tasks_read on storage.objects
  for select to authenticated
  using (bucket_id = 'photos' and tasks.may_read_photo(name));

create policy photos_tasks_upload on storage.objects
  for insert to authenticated
  with check (bucket_id = 'photos' and tasks.may_upload_photo(name));

-- No update or delete rule: photos are only ever added.
