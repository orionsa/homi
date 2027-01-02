-- When the timer calls the app (migration 0049; decision #110). All of it is
-- undone at the end, so no call is ever sent.
begin;
select no_plan();

-- Whatever the local database holds is out of the way first, so each question
-- below starts from "nothing to do".
update notifications.queue set withdrawn_at = now()
  where sent_at is null and withdrawn_at is null;
update tasks.tasks set reminded_for = remind_at where remind_at is distinct from reminded_for;
update tasks.events set reminded_for = remind_at where remind_at is distinct from reminded_for;
update google.calendar_connections
  set claimed_until = now() + interval '1 day', removal_until = now() + interval '1 day'
  where removal = 'pending';
update google.calendar_connections set claimed_until = now() + interval '1 day'
  where ended_at is null;

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000491', 'job-calls@example.com');
insert into identity.houses (id, name) values
  ('11111111-0000-4000-8000-000000000491', 'Job calls house');
insert into identity.members (id, house_id, user_id, display_name, color, role) values
  ('aaaaaaaa-0000-4000-8000-000000000491', '11111111-0000-4000-8000-000000000491',
   'a0000000-0000-4000-8000-000000000491', 'Admin', 1, 'admin');

-- ---- The budget for a day with nothing due (decision #111) ----------------------------------------
-- See "Processor-time budget" in docs/architecture/architecture.md before changing these.

select is_empty(
  $$ select jobname, schedule from cron.job
     where schedule !~ '^[0-9]+ [^ ]+ [^ ]+ [^ ]+ [^ ]+$' and platform.has_job_work(jobname)
       -- The one schedule that never calls the app; checked at the end.
       and jobname <> 'assistant-forget' $$,
  'a job that runs more than once an hour has a question in platform.has_job_work');

-- Counts every day as a full one, and any hour field but a single hour as every hour.
select cmp_ok(
  (select sum(
     case when schedule ~ '^[0-9]+ [^ ]+ [^ ]+ [^ ]+ [^ ]+$' then 1 else 60 end
     * case when split_part(schedule, ' ', 2) ~ '^[0-9]+$' then 1 else 24 end)
   from cron.job where platform.has_job_work(jobname) and jobname <> 'assistant-forget'),
  '<=', 200::bigint, 'with nothing due, the timer calls the app at most 200 times a day');

-- ---- notifications-send -----------------------------------------------------------------

select ok(not platform.has_job_work('notifications-send'), 'no notification: no call');

insert into notifications.queue (id, house_id, member_id, type, subject_type, subject_id, params, link, dedupe_key, deliver_after)
values ('c0000000-0000-4000-8000-000000000491', '11111111-0000-4000-8000-000000000491',
  'aaaaaaaa-0000-4000-8000-000000000491', 'task_reminder', 'task', 'x', '{}', '/tasks', 'job-calls',
  now() + interval '1 minute');
select ok(not platform.has_job_work('notifications-send'), 'one for later (quiet hours): no call yet');
update notifications.queue set deliver_after = now() where dedupe_key = 'job-calls';
select ok(platform.has_job_work('notifications-send'), 'its time has come: call');
update notifications.queue set claimed_until = now() + interval '1 minute' where dedupe_key = 'job-calls';
select ok(not platform.has_job_work('notifications-send'), 'being sent, or waiting for a retry: no call');
update notifications.queue set claimed_until = now() - interval '1 second' where dedupe_key = 'job-calls';
select ok(platform.has_job_work('notifications-send'), 'cut off, or its retry is due: call');
update notifications.queue set sent_at = now() where dedupe_key = 'job-calls';
select ok(not platform.has_job_work('notifications-send'), 'sent: no call');

-- ---- tasks-reminders ------------------------------------------------------------------------

select ok(not platform.has_job_work('tasks-reminders'), 'no reminder: no call');
insert into tasks.tasks (id, house_id, title, type, due_on, remind_at) values
  ('d0000000-0000-4000-8000-000000000491', '11111111-0000-4000-8000-000000000491', 'Task', 'todo',
   current_date + 1, now() + interval '1 minute');
select ok(not platform.has_job_work('tasks-reminders'), 'a reminder for later: no call yet');
update tasks.tasks set remind_at = now() where id = 'd0000000-0000-4000-8000-000000000491';
select ok(platform.has_job_work('tasks-reminders'), 'a task''s reminder is due: call');
update identity.houses set deleted_at = now() where id = '11111111-0000-4000-8000-000000000491';
select ok(not platform.has_job_work('tasks-reminders'), 'in a deleted house: no call');
update identity.houses set deleted_at = null where id = '11111111-0000-4000-8000-000000000491';
update tasks.tasks set reminded_for = remind_at where id = 'd0000000-0000-4000-8000-000000000491';
select ok(not platform.has_job_work('tasks-reminders'), 'sent for that time: no call');
insert into tasks.events (id, house_id, title, kind, start_on, remind_at) values
  ('e0000000-0000-4000-8000-000000000491', '11111111-0000-4000-8000-000000000491', 'Event', 'all_day',
   current_date + 1, now());
select ok(platform.has_job_work('tasks-reminders'), 'an event''s reminder is due: call');

-- ---- google-calendar-sync ---------------------------------------------------------------------

-- `updated_at` is set by a trigger, so "a while ago" needs it off.
create function pg_temp.saved_long_ago() returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  update tasks.tasks set updated_at = now() - interval '2 hours';
  update tasks.events set updated_at = now() - interval '2 hours';
  update tasks.event_participants set updated_at = now() - interval '2 hours';
  set local session_replication_role = origin;
end;
$$;
-- On a whole hour every connected calendar is looked at, so "no call" can't be seen then.
create function pg_temp.quiet_calendar(description text) returns text language sql as $$
  select ok(platform.has_job_work('google-calendar-sync') = (extract(minute from now()) = 0), description);
$$;

select pg_temp.saved_long_ago();
select ok(not platform.has_job_work('google-calendar-sync'), 'nobody connected: no call');

insert into google.calendar_connections (id, house_id, member_id, google_email, syncs_from) values
  ('1a000000-0000-4000-8000-000000000491', '11111111-0000-4000-8000-000000000491',
   'aaaaaaaa-0000-4000-8000-000000000491', 'job.calls@example.com', current_date);
select ok(platform.has_job_work('google-calendar-sync'), 'connected, never synced: call');
update google.calendar_connections set claimed_until = now() + interval '5 minutes'
  where id = '1a000000-0000-4000-8000-000000000491';
select ok(not platform.has_job_work('google-calendar-sync'), 'a sync is going: no call');
update google.calendar_connections set claimed_until = null, last_error = 'calendar_unsure'
  where id = '1a000000-0000-4000-8000-000000000491';
select pg_temp.quiet_calendar('Google may have made a calendar: no call for an hour');
update google.calendar_connections set synced_fingerprint = 'same', calendar_id = 'made-up', last_error = null
  where id = '1a000000-0000-4000-8000-000000000491';
select pg_temp.quiet_calendar('synced, and nothing saved since: no call');
update tasks.tasks set title = 'Changed' where id = 'd0000000-0000-4000-8000-000000000491';
select ok(platform.has_job_work('google-calendar-sync'), 'something was just saved in the house: call');
select pg_temp.saved_long_ago();
update google.calendar_connections set synced_fingerprint = null, last_error = 'timeout'
  where id = '1a000000-0000-4000-8000-000000000491';
select ok(platform.has_job_work('google-calendar-sync'), 'the last sync failed: call');
update google.calendar_connections
  set ended_at = now(), ended_reason = 'disconnected', removal = 'pending',
      removal_until = now() + interval '1 day'
  where id = '1a000000-0000-4000-8000-000000000491';
select ok(platform.has_job_work('google-calendar-sync'), 'a calendar waits to be removed: call');
update google.calendar_connections set removal = 'done', removal_until = null
  where id = '1a000000-0000-4000-8000-000000000491';
select ok(not platform.has_job_work('google-calendar-sync'), 'removed: no call');

-- ---- Whose turn it is ----------------------------------------------------------------------------

select ok(platform.has_job_work('finance-income'), 'a job without a question always may have work');

-- How many of a day's scheduled turns a job gets.
create function pg_temp.turns(job text, every interval, first interval, on_test boolean) returns bigint
language sql as $$
  select count(*) from generate_series(
    timestamptz '2027-01-05 00:00Z' + first, timestamptz '2027-01-05 23:59Z', every) as moment
  where platform.is_job_turn(job, on_test, moment);
$$;
select is(pg_temp.turns('notifications-send', '1 minute', '0', false), 1440::bigint, 'production: every minute');
select is(pg_temp.turns('notifications-send', '1 minute', '0', true), 96::bigint, 'test: every 15 minutes');
select is(pg_temp.turns('tasks-reminders', '5 minutes', '0', true), 96::bigint, 'test: reminders every 15 minutes');
select is(pg_temp.turns('google-calendar-sync', '5 minutes', '0', true), 96::bigint, 'test: calendars every 15 minutes');
select is(pg_temp.turns('documents-renewals', '1 hour', '35 minutes', true), 4::bigint, 'test: hourly jobs every 6 hours');
select is(pg_temp.turns('heartbeat', '1 hour', '0', true), 4::bigint, 'test: heartbeat every 6 hours');
select is(pg_temp.turns('tasks-occurrences', '1 day', '2 hours 15 minutes', true), 1::bigint, 'test: the daily job still runs');

-- ---- The call itself --------------------------------------------------------------------------------

delete from vault.secrets where name in ('homi_app_url', 'homi_job_secret', 'homi_vercel_bypass');
select vault.create_secret('http://127.0.0.1:9', 'homi_app_url');
select vault.create_secret(gen_random_uuid()::text, 'homi_job_secret');
select ok(platform.call_job_when_due('heartbeat') is not null, 'its turn, with work: the app is called');
select ok(platform.call_job_when_due('notifications-send') is null, 'nothing due: the app is not called');
select is((select count(*) from net.http_request_queue where url = 'http://127.0.0.1:9/api/jobs/notifications-send'),
  0::bigint, 'and nothing waits to be sent');

select is_empty(
  $$ select f, r from unnest(array[
       'platform.call_job_when_due(text)', 'platform.has_job_work(text)',
       'platform.is_job_turn(text,boolean,timestamptz)', 'notifications.has_due()',
       'tasks.has_due_reminders()', 'tasks.changed_since(uuid,timestamptz)',
       'identity.is_house_open(uuid)', 'google.has_calendar_work()']) f,
     unnest(array['anon', 'authenticated', 'service_role']) r
     where has_function_privilege(r, f, 'execute') $$,
  'only the database''s owner may ask or call');

select is_empty(
  $$ select jobname from cron.job
     where command <> format('select platform.call_job_when_due(%L)', jobname)
       and jobname <> 'assistant-forget' $$,
  'every schedule goes through platform.call_job_when_due');

-- The exception (spec 016, research R9; decision #122): it works inside the database.
select is(
  (select command from cron.job where jobname = 'assistant-forget'),
  'select assistant.forget_expired()', 'the schedule that forgets questions runs one function');
select ok(
  (select prosrc !~* 'call_job|net\.|http' from pg_proc
   where oid = 'assistant.forget_expired()'::regprocedure),
  'and that function never calls the app');

select * from finish();
rollback;
