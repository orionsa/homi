-- Fewer calls from the timer to the app (decision #110; architecture.md,
-- "Scheduled jobs").
--
-- Every call from Supabase Cron starts the app on Vercel, whose free plan
-- includes 4 hours of processor time a month. Asking every minute, on two
-- projects, whether there's anything to do used more than that, and Vercel
-- paused Homi. Now the database, which is awake anyway, asks itself first:
--
--   1. `notifications-send`, `tasks-reminders` and `google-calendar-sync` are
--      looked at as often as before, but the app is called only when there's
--      something for them to do.
--   2. On the test project every job but the daily one gets fewer turns.
--   3. `heartbeat` runs every hour instead of every 10 minutes.
--
-- The questions below only decide whether to call. What is really due is
-- still decided by each job in the app, so a call too many does no harm. A
-- question must never answer "no" while its job has something to do: whoever
-- changes what a job looks for changes its question here too.
--
-- Each question belongs to the module whose tables it reads.

-- ---- notifications-send: a phone notification is due ------------------------------------

-- The same rows as `claimDue` (src/modules/notifications/commands/claim.ts).
create function notifications.has_due()
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from notifications.queue
    where deliver_after <= now()
      and sent_at is null
      and withdrawn_at is null
      and deleted_at is null
      and (claimed_until is null or claimed_until < now()));
$$;

-- ---- tasks-reminders: a reminder's time has come ------------------------------------------

-- Whether a house exists and isn't deleted. For other modules' questions here.
create function identity.is_house_open(house uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from identity.houses h where h.id = house and h.deleted_at is null);
$$;

-- The same rows as `sendDueReminders` (src/modules/tasks/commands/sendDueReminders.ts).
-- That one leaves out deleted houses, so this does too: their reminders stay
-- unhandled, and would otherwise call the app for ever.
create function tasks.has_due_reminders()
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from tasks.tasks t
    where t.remind_at is not null and t.remind_at <= now()
      and t.remind_at is distinct from t.reminded_for
      and t.status not in ('done', 'cancelled') and t.deleted_at is null
      and identity.is_house_open(t.house_id)
  ) or exists (
    select 1 from tasks.events e
    where e.remind_at is not null and e.remind_at <= now()
      and e.remind_at is distinct from e.reminded_for and e.deleted_at is null
      and identity.is_house_open(e.house_id));
$$;

-- ---- google-calendar-sync: a calendar may differ from Homi ----------------------------------

-- Whether anything a personal calendar shows was saved in the house since then.
create function tasks.changed_since(house uuid, since timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from tasks.tasks where house_id = house and updated_at >= since)
    or exists (select 1 from tasks.events where house_id = house and updated_at >= since)
    or exists (
      select 1 from tasks.event_participants where house_id = house and updated_at >= since);
$$;

-- Whether a calendar really differs is worked out in the app, as the adult
-- whose it is (spec 013, research R3). This asks something simpler:
--   - a calendar is waiting to be removed; or
--   - a connected one was never completely synced, or its last sync was cut
--     off or failed (a sync forgets the fingerprint until it's complete); or
--   - something in its house was saved in the last 15 minutes. Changes are
--     synced right after they're made; this gives the job three tries at one
--     that was missed; or
--   - it's a whole hour: every connected calendar is looked at, whatever the
--     questions above say.
-- One that a sync has at the moment is left to it. One for which Google may
-- already have made a calendar waits an hour, as in `claimCalendar`
-- (src/modules/google/commands/calendar/store.ts).
create function google.has_calendar_work()
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from google.calendar_connections c
    where c.removal = 'pending'
      and (c.claimed_until is null or c.claimed_until <= now() or c.removal_until <= now())
  ) or exists (
    select 1 from google.calendar_connections c
    where c.ended_at is null and c.deleted_at is null
      and (c.claimed_until is null or c.claimed_until <= now())
      and (
        extract(minute from now()) = 0
        or tasks.changed_since(c.house_id, now() - interval '15 minutes')
        or (
          c.synced_fingerprint is null
          and (c.calendar_id is not null
            or c.last_error is distinct from 'calendar_unsure'
            or c.updated_at <= now() - interval '1 hour'))));
$$;

-- ---- Whether a job gets this turn -------------------------------------------------------------

-- On the test project a job gets fewer turns. In production, every one.
--   - `notifications-send`: every 15 minutes, a minute after the reminders,
--     so a reminder's notification goes out in the same round;
--   - `tasks-reminders`, `google-calendar-sync`: every 15 minutes;
--   - `tasks-occurrences` runs once a day anyway;
--   - the hourly ones: every 6 hours.
create function platform.is_job_turn(job text, on_test_project boolean, moment timestamptz)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when not on_test_project then true
    when job = 'tasks-occurrences' then true
    when job = 'notifications-send'
      then extract(minute from moment at time zone 'UTC')::int % 15 = 1
    when job in ('tasks-reminders', 'google-calendar-sync')
      then extract(minute from moment at time zone 'UTC')::int % 15 = 0
    else extract(hour from moment at time zone 'UTC')::int % 6 = 0
  end;
$$;

-- Whether the job may have something to do. A job without a question always may.
create function platform.has_job_work(job text)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
begin
  return case job
    when 'notifications-send' then notifications.has_due()
    when 'tasks-reminders' then tasks.has_due_reminders()
    when 'google-calendar-sync' then google.has_calendar_work()
    else true
  end;
end;
$$;

-- What the timer runs: calls the app when it's the job's turn and there may be
-- something to do. Returns null when it didn't call. `platform.call_job`
-- (0004) still calls at once, for running a job by hand.
--
-- The test project is the one that has `homi_vercel_bypass` in its Vault:
-- only its app is behind Vercel's sign-in (setup guide, part 4.6).
create function platform.call_job_when_due(job text)
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  on_test_project boolean := exists (
    select 1 from vault.secrets where name = 'homi_vercel_bypass');
begin
  if not platform.is_job_turn(job, on_test_project, now()) then
    return null;
  end if;
  if not platform.has_job_work(job) then
    return null;
  end if;
  return platform.call_job(job);
end;
$$;

-- For the timer alone, which runs as the database's owner.
revoke all on function notifications.has_due() from public, anon, authenticated, service_role;
revoke all on function tasks.has_due_reminders() from public, anon, authenticated, service_role;
revoke all on function tasks.changed_since(uuid, timestamptz) from public, anon, authenticated, service_role;
revoke all on function identity.is_house_open(uuid) from public, anon, authenticated, service_role;
revoke all on function google.has_calendar_work() from public, anon, authenticated, service_role;
revoke all on function platform.is_job_turn(text, boolean, timestamptz) from public, anon, authenticated, service_role;
revoke all on function platform.has_job_work(text) from public, anon, authenticated, service_role;
revoke all on function platform.call_job_when_due(text) from public, anon, authenticated, service_role;

-- ---- The schedules --------------------------------------------------------------------------------

-- Scheduling by name replaces the existing schedule of the same name.
select cron.schedule('heartbeat', '0 * * * *', $$select platform.call_job_when_due('heartbeat')$$);
select cron.schedule('notifications-send', '* * * * *', $$select platform.call_job_when_due('notifications-send')$$);
select cron.schedule('tasks-reminders', '*/5 * * * *', $$select platform.call_job_when_due('tasks-reminders')$$);
select cron.schedule('google-calendar-sync', '*/5 * * * *', $$select platform.call_job_when_due('google-calendar-sync')$$);
select cron.schedule('finance-income', '5 * * * *', $$select platform.call_job_when_due('finance-income')$$);
select cron.schedule('tasks-unassigned-soon', '20 * * * *', $$select platform.call_job_when_due('tasks-unassigned-soon')$$);
select cron.schedule('finance-bills-waiting', '25 * * * *', $$select platform.call_job_when_due('finance-bills-waiting')$$);
select cron.schedule('documents-renewals', '35 * * * *', $$select platform.call_job_when_due('documents-renewals')$$);
select cron.schedule('google-sheets-refresh', '45 * * * *', $$select platform.call_job_when_due('google-sheets-refresh')$$);
select cron.schedule('tasks-occurrences', '15 2 * * *', $$select platform.call_job_when_due('tasks-occurrences')$$);
