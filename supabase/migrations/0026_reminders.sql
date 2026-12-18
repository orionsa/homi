-- Spec 008, T013: reminders on tasks and events, and the house's defaults
-- (AC-4.1, AC-4.3 – AC-4.6, AC-4.8; research R9; data-model.md "tasks:
-- reminders and house defaults").
--
-- `reminder` is the person's choice; `remind_at` is when it comes, worked
-- out by the tasks module on every save (house time zone, 09:00 for dates
-- without a time); `reminded_for` is the `remind_at` a reminder was sent
-- or skipped for, so each time is sent once, and a later date again.

create function tasks.is_reminder(value text) returns boolean
language sql immutable
set search_path = ''
as $$
  select value in ('none', 'at_time', 'hour_before', 'day_before', 'two_days_before', 'week_before')
$$;

alter table tasks.tasks
  add column reminder text not null default 'day_before' check (tasks.is_reminder(reminder)),
  add column remind_at timestamptz,
  add column reminded_for timestamptz;

alter table tasks.events
  add column reminder text not null default 'day_before' check (tasks.is_reminder(reminder)),
  add column remind_at timestamptz,
  add column reminded_for timestamptz;

alter table tasks.series
  add column reminder text not null default 'day_before' check (tasks.is_reminder(reminder));

-- What the reminders job looks for (T014): due, not yet sent for this time.
create index tasks_reminders_due on tasks.tasks (remind_at)
  where remind_at is not null and remind_at is distinct from reminded_for
    and status not in ('done', 'cancelled') and deleted_at is null;
create index events_reminders_due on tasks.events (remind_at)
  where remind_at is not null and remind_at is distinct from reminded_for
    and deleted_at is null;

-- The house's defaults for new tasks and events (AC-4.5). No row means
-- "1 day before" for both.
create table tasks.house_defaults (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  task_reminder text not null default 'day_before'
    check (tasks.is_reminder(task_reminder) and task_reminder <> 'hour_before'),
  event_reminder text not null default 'day_before'
    check (tasks.is_reminder(event_reminder) and event_reminder <> 'hour_before'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id)
);

create unique index house_defaults_once on tasks.house_defaults (house_id) where deleted_at is null;

select platform.enable_household_table('tasks.house_defaults');

-- Filling in what exists (AC-4.6): every task with a date and every event
-- gets "1 day before", as spec 007 promised; a reminder whose time has
-- passed is marked handled, so nothing old is ever sent. Dates without a
-- time remind at 09:00 house time; a time slot at the same time the day
-- before. The audit triggers stay on: this is a change like any other.
update tasks.tasks t
set remind_at = case
      when t.starts_at is not null
        then ((t.starts_at at time zone h.time_zone) - interval '1 day') at time zone h.time_zone
      else ((t.due_on - 1) + time '09:00') at time zone h.time_zone
    end
from identity.houses h
where h.id = t.house_id and (t.starts_at is not null or t.due_on is not null);

update tasks.events e
set remind_at = case
      when e.starts_at is not null
        then ((e.starts_at at time zone h.time_zone) - interval '1 day') at time zone h.time_zone
      else ((e.start_on - 1) + time '09:00') at time zone h.time_zone
    end
from identity.houses h
where h.id = e.house_id;

update tasks.tasks set reminded_for = remind_at where remind_at <= now();
update tasks.events set reminded_for = remind_at where remind_at <= now();
