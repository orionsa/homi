-- Spec 011, T010: the `sheets_export_failed` notification type
-- (specs/011-sheets-export/data-model.md, Notifications; research R10).
--
-- One new type in the list (the same list is NOTIFICATION_TYPES in
-- src/modules/notifications/rules/catalog.ts), so a person can turn "Google
-- Sheets export" off. And one new thing a notification can be about, a
-- spreadsheet, so a waiting one can be withdrawn when the copy works again.
-- Both only add values: every row already stored still fits.
create or replace function notifications.is_type(value text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select value in ('task_asked', 'task_answered', 'task_reminder', 'task_unassigned_soon',
                   'task_comment', 'event_reminder', 'going_shopping', 'bill_waiting',
                   'budget_alert', 'renewal_coming_up', 'sheets_export_failed', 'test', 'summary');
$$;

alter table notifications.queue drop constraint queue_subject_type_check;
alter table notifications.queue
  add constraint queue_subject_type_check
  check (subject_type in ('task', 'event', 'series', 'trip', 'bill_period', 'spreadsheet'));
