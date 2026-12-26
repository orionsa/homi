-- Spec 013, T010: the `calendar_sync_stopped` notification type
-- (specs/013-calendar-sync/data-model.md, Notifications; research R8).
--
-- One new type in the list (the same list is NOTIFICATION_TYPES in
-- src/modules/notifications/rules/catalog.ts), so a person can turn "Google
-- Calendar" off. And one new thing a notification can be about, a calendar
-- connection, so a waiting one can be withdrawn when syncing works again.
-- Both only add values: every row already stored still fits.
create or replace function notifications.is_type(value text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select value in ('task_asked', 'task_answered', 'task_reminder', 'task_unassigned_soon',
                   'task_comment', 'event_reminder', 'going_shopping', 'bill_waiting',
                   'budget_alert', 'renewal_coming_up', 'sheets_export_failed',
                   'calendar_sync_stopped', 'test', 'summary');
$$;

alter table notifications.queue drop constraint queue_subject_type_check;
alter table notifications.queue
  add constraint queue_subject_type_check
  check (subject_type in ('task', 'event', 'series', 'trip', 'bill_period', 'spreadsheet', 'calendar'));

-- The sync ends a connection itself when the access or the calendar is gone.
-- It takes the same lock as connecting (0045), so an adult who connects again
-- at that moment keeps their new access.
grant execute on function google.lock_calendar(uuid) to service_role;
