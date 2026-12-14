-- Spec 007, T001: the tasks schema (specs/007-tasks-events/data-model.md;
-- research R1, R2, R4, R5).
--
-- Eight household tables, each set up with platform.enable_household_table
-- (house isolation, audit columns and log, soft delete, no hard delete):
-- events and their participants, repeating series with their rotation and
-- acceptances, tasks, who a task is for, and comments. Task and event photos
-- come in their own migration (T016). Every reference to another house row,
-- members included, is a composite key on (house_id, id), so a row can never
-- point into another house (decision #61).
--
-- No reminder columns (the notifications spec adds them) and no renewal
-- columns (the documents spec adds them) (research R1).
--
-- Nothing here is visible in the app yet: screens come later, behind the
-- `tasks` release switch added at the end.

create schema tasks;
grant usage on schema tasks to authenticated, service_role;

-- One line of text as people type it, normalised: 1–max characters, trimmed,
-- inner spaces collapsed (titles, places, guest names). The same rule as
-- src/modules/tasks/schemas.ts.
create function tasks.is_line(value text, max_length integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select char_length(value) between 1 and max_length
    and value = regexp_replace(btrim(value), '\s+', ' ', 'g');
$$;

-- Free text that may have several lines: 1–max characters, trimmed at both
-- ends (descriptions, notes, comments, decline reasons).
create function tasks.is_text(value text, max_length integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  -- Any white space counts at the ends (new lines and tabs too), as in the app's own check.
  select char_length(value) between 1 and max_length
    and value = regexp_replace(value, '^\s+|\s+$', '', 'g');
$$;

-- Days of the week for a weekly series: 0 (Sunday) to 6, at least one, each once.
create function tasks.are_weekdays(days smallint[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select cardinality(days) between 1 and 7
    and (select bool_and(d between 0 and 6) from unnest(days) d)
    and (select count(distinct d) from unnest(days) d) = cardinality(days);
$$;

-- ---- Events -----------------------------------------------------------------------

create table tasks.events (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  title text not null check (tasks.is_line(title, 100)),
  -- A time slot on one day, all day on one date, or a range of days (AC-6.1).
  kind text not null check (kind in ('slot', 'all_day', 'days')),
  starts_at timestamptz,
  ends_at timestamptz,
  start_on date,
  end_on date,
  location text check (location is null or tasks.is_line(location, 200)),
  note text check (note is null or tasks.is_text(note, 2000)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  constraint kind_columns check (
    (kind = 'slot' and starts_at is not null and start_on is null and end_on is null)
    or (kind = 'all_day' and start_on is not null and end_on is null
        and starts_at is null and ends_at is null)
    or (kind = 'days' and start_on is not null and end_on is not null and end_on > start_on
        and starts_at is null and ends_at is null)),
  constraint ends_after_start check (ends_at is null or ends_at > starts_at)
);

create index events_by_day on tasks.events (house_id, start_on);
create index events_by_time on tasks.events (house_id, starts_at);

create table tasks.event_participants (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  event_id uuid not null,
  -- A member of the house, kids included, or a guest with no account (AC-6.2).
  member_id uuid,
  guest_name text check (guest_name is null or tasks.is_line(guest_name, 60)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, event_id) references tasks.events (house_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id),
  constraint member_or_guest check ((member_id is null) <> (guest_name is null))
);

create unique index event_participants_member_once
  on tasks.event_participants (event_id, member_id)
  where deleted_at is null and member_id is not null;

-- ---- Repeating series (research R5) -----------------------------------------------

create table tasks.series (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  -- The rule.
  frequency text not null check (frequency in ('daily', 'weekly', 'monthly', 'yearly')),
  interval smallint not null default 1 check (interval between 1 and 99),
  weekdays smallint[] check (weekdays is null or tasks.are_weekdays(weekdays)),
  month_day smallint check (month_day between 1 and 31),
  month_week smallint check (month_week between 1 and 5),
  month_weekday smallint check (month_weekday between 0 and 6),
  starts_on date not null,
  -- "Until a date", and set when "from now on" or deleting ends the series.
  ends_on date,
  -- "After N times".
  end_count smallint check (end_count between 1 and 999),
  -- The template each occurrence is made from.
  type text not null check (type in ('todo', 'appointment')),
  title text not null check (tasks.is_line(title, 100)),
  description text check (description is null or tasks.is_text(description, 2000)),
  location text check (location is null or tasks.is_line(location, 200)),
  start_time time,
  end_time time,
  -- Members, kids included; checked by the module and copied to each
  -- occurrence's task_for_whom.
  for_whom uuid[] not null default '{}',
  -- The assignee when there is no rotation.
  assignee_id uuid,
  event_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, assignee_id) references identity.members (house_id, id),
  foreign key (house_id, event_id) references tasks.events (house_id, id),
  constraint weekdays_when_weekly check ((frequency = 'weekly') = (weekdays is not null)),
  constraint month_day_or_weekday check (
    (frequency = 'monthly' and (month_day is null) <> (month_week is null))
    or (frequency <> 'monthly' and month_day is null and month_week is null)),
  constraint month_week_with_weekday check ((month_week is null) = (month_weekday is null)),
  -- "From now on" on the first date ends the old series the day before it.
  constraint ends_after_start check (ends_on is null or ends_on >= starts_on - 1),
  constraint template_times check (
    (type = 'todo' and start_time is null and end_time is null and location is null)
    or (type = 'appointment' and start_time is not null
        and (end_time is null or end_time > start_time)))
);

create table tasks.series_rotation (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  series_id uuid not null,
  member_id uuid not null,
  -- The order of turns: 0, 1, 2… (AC-9.4). A removed member's row is
  -- soft-deleted and the others keep their order.
  position smallint not null check (position >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, series_id) references tasks.series (house_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id)
);

create unique index series_rotation_position_once
  on tasks.series_rotation (series_id, position) where deleted_at is null;
create unique index series_rotation_member_once
  on tasks.series_rotation (series_id, member_id) where deleted_at is null;

create table tasks.series_acceptances (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  series_id uuid not null,
  member_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, series_id) references tasks.series (house_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id)
);

create unique index series_acceptances_once
  on tasks.series_acceptances (series_id, member_id) where deleted_at is null;

-- ---- Tasks (research R2, R4) ---------------------------------------------------------

create table tasks.tasks (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  type text not null check (type in ('todo', 'appointment')),
  title text not null check (tasks.is_line(title, 100)),
  description text check (description is null or tasks.is_text(description, 2000)),
  location text check (location is null or tasks.is_line(location, 200)),
  -- A to-do's due date, in the house's time zone.
  due_on date,
  -- An appointment's start and end (the end on the same day in the house's
  -- time zone, checked by the module).
  starts_at timestamptz,
  ends_at timestamptz,
  status text not null default 'open'
    check (status in ('open', 'waiting', 'accepted', 'done', 'cancelled')),
  assignee_id uuid,
  -- Who set the current assignee (AC-2.1).
  assigned_by uuid,
  -- The last decline, until someone takes or assigns the task (AC-2.5).
  declined_by uuid,
  decline_reason text check (decline_reason is null or tasks.is_text(decline_reason, 200)),
  -- The status to go back to on "Not done after all" (AC-1.7).
  status_before_done text check (status_before_done in ('open', 'waiting', 'accepted')),
  done_at timestamptz,
  done_by uuid,
  cancelled_at timestamptz,
  cancelled_by uuid,
  event_id uuid,
  -- An occurrence of a repeating series (research R5).
  series_id uuid,
  occurs_on date,
  occurrence_number integer check (occurrence_number >= 0),
  -- Changed "just this one".
  detached boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, assignee_id) references identity.members (house_id, id),
  foreign key (house_id, assigned_by) references identity.members (house_id, id),
  foreign key (house_id, declined_by) references identity.members (house_id, id),
  foreign key (house_id, done_by) references identity.members (house_id, id),
  foreign key (house_id, cancelled_by) references identity.members (house_id, id),
  foreign key (house_id, event_id) references tasks.events (house_id, id),
  foreign key (house_id, series_id) references tasks.series (house_id, id),
  constraint type_columns check (
    (type = 'todo' and starts_at is null and ends_at is null and location is null)
    or (type = 'appointment' and starts_at is not null and due_on is null)),
  constraint ends_after_start check (ends_at is null or ends_at > starts_at),
  -- Status and assignee agree, so a task is always in exactly one list (SC-003).
  constraint status_and_assignee check (
    (status = 'open' and assignee_id is null)
    or (status in ('waiting', 'accepted') and assignee_id is not null)
    or status in ('done', 'cancelled')),
  constraint done_together check (
    (status = 'done') = (done_at is not null)
    and (done_at is null) = (done_by is null)
    and (status = 'done') = (status_before_done is not null)),
  constraint cancelled_together check (
    (status = 'cancelled') = (cancelled_at is not null)
    and (cancelled_at is null) = (cancelled_by is null)),
  constraint reason_with_decline check (decline_reason is null or declined_by is not null),
  constraint occurrence_together check (
    (series_id is null) = (occurs_on is null)
    and (series_id is null) = (occurrence_number is null)
    and (series_id is not null or not detached))
);

create index tasks_by_status on tasks.tasks (house_id, status);
create index tasks_by_assignee on tasks.tasks (house_id, assignee_id, status);
create index tasks_by_due on tasks.tasks (house_id, due_on);
create index tasks_by_start on tasks.tasks (house_id, starts_at);
create index tasks_by_event on tasks.tasks (house_id, event_id);
-- One occurrence per series and date, so the daily job can run twice (R5).
create unique index tasks_occurrence_once
  on tasks.tasks (series_id, occurs_on) where deleted_at is null and series_id is not null;

create table tasks.task_for_whom (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  task_id uuid not null,
  -- Any member, kids included.
  member_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, task_id) references tasks.tasks (house_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id)
);

create unique index task_for_whom_once
  on tasks.task_for_whom (task_id, member_id) where deleted_at is null;

-- ---- Comments (AC-7.1, AC-7.2) ---------------------------------------------------------

create table tasks.comments (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  task_id uuid not null,
  author_id uuid not null,
  body text not null check (tasks.is_text(body, 1000)),
  edited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, task_id) references tasks.tasks (house_id, id),
  foreign key (house_id, author_id) references identity.members (house_id, id)
);

create index comments_by_task on tasks.comments (task_id, created_at);

select platform.enable_household_table('tasks.events');
select platform.enable_household_table('tasks.event_participants');
select platform.enable_household_table('tasks.series');
select platform.enable_household_table('tasks.series_rotation');
select platform.enable_household_table('tasks.series_acceptances');
select platform.enable_household_table('tasks.tasks');
select platform.enable_household_table('tasks.task_for_whom');
select platform.enable_household_table('tasks.comments');

-- Only the author writes, edits or deletes their comment (AC-7.2), on top of
-- the house rule. Restrictive: both must allow it. Jobs and the seed use the
-- service role, which row-level security doesn't apply to.
create policy comments_author_writes on tasks.comments
  as restrictive
  for insert to authenticated
  with check (author_id = platform.current_member_id());
create policy comments_author_changes on tasks.comments
  as restrictive
  for update to authenticated
  using (author_id = platform.current_member_id())
  with check (author_id = platform.current_member_id());

-- ---- Release switch ---------------------------------------------------------------

insert into platform.release_switches (feature) values ('tasks') on conflict do nothing;
