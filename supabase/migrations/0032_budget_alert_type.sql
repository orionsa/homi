-- Spec 009, T007: the `budget_alert` notification type
-- (specs/009-finance-dashboard/data-model.md, notifications.is_type; research R4).
--
-- One new type in spec 008's list. queue.type and preferences.type accept it
-- through this function, so a person can also turn "Budget alerts" off. The
-- same list is NOTIFICATION_TYPES in src/modules/notifications/rules/catalog.ts.
-- Only adds a value: every row already stored still fits.
create or replace function notifications.is_type(value text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select value in ('task_asked', 'task_answered', 'task_reminder', 'task_unassigned_soon',
                   'task_comment', 'event_reminder', 'going_shopping', 'bill_waiting',
                   'budget_alert', 'test', 'summary');
$$;
