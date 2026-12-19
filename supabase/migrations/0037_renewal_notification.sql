-- Spec 010, T015: the `renewal_coming_up` notification type and its two
-- snooze buttons (specs/010-documents-renewals/data-model.md, Notifications;
-- research R5, R6).
--
-- One new type in the list (the same list is NOTIFICATION_TYPES in
-- src/modules/notifications/rules/catalog.ts): queue.type and
-- preferences.type accept it through this function, so a person can turn
-- "Renewals" off. The queue's buttons gain "Remind me tomorrow" and "Remind
-- me in a week". Both only add values: every row already stored still fits.
create or replace function notifications.is_type(value text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select value in ('task_asked', 'task_answered', 'task_reminder', 'task_unassigned_soon',
                   'task_comment', 'event_reminder', 'going_shopping', 'bill_waiting',
                   'budget_alert', 'renewal_coming_up', 'test', 'summary');
$$;

alter table notifications.queue drop constraint queue_actions_check;
alter table notifications.queue
  add constraint queue_actions_check
  check (actions <@ array['accept', 'decline', 'take', 'done', 'paid', 'open_list', 'enter_amount',
                          'snooze_day', 'snooze_week']
         and cardinality(actions) <= 3);
