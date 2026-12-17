# Data model: Notifications and Today

## Schemas and migrations

The `notifications` schema is new (research R1). It also adds columns and one table in `tasks`, one step in `identity`, and one policy in `platform`.

Every new table is set up with `platform.enable_household_table` (spec 001). That gives it:
- `id`, `house_id`, `created_at/by`, `updated_at/by`, `deleted_at/by`;
- row-level security for the house's active members;
- the audit trigger;
- no hard delete. The one exception is `notifications.eraseMember`, the erasure path, which runs as the service role.

Every `notifications` table also has a `member_id` (→ `identity.members`, composite key `(house_id, member_id)`, decision #61), and a **restrictive** policy for select, insert and update: `member_id = platform.current_member_id()`. So only its owner reads or changes a row, even inside the house (R10).

Migrations, each landing with the task that first needs it:
- **0021_notifications.sql**: the schema and its tables, the policies, the audit-log rule, the `notifications` switch and the `notifications` setup step;
- **0022_notifications_send_job.sql**: `cron.schedule` for `notifications-send` (every minute; T004);
- **0023_notifications_devices.sql**: `notifications.take_over_device`, for one browser used by two accounts (T006, below);
- **0024_finance_bills_waiting_job.sql**: `cron.schedule` for `finance-bills-waiting` (hourly at minute 25; T010);
- **0025_tasks_unassigned_soon_job.sql**: `cron.schedule` for `tasks-unassigned-soon` (hourly at minute 20; T011);
- **the reminders migration** (the next free number when it merges, T013): the reminder columns on tasks, events and series, `tasks.house_defaults`, and filling in existing rows;
- **one migration per later job** (the next free number each): `cron.schedule` for `tasks-reminders` (every 5 minutes), `tasks-unassigned-soon` (hourly at minute 20) and `finance-bills-waiting` (hourly at minute 25). A migration already applied is never run again, so a job's line can't be added to an earlier file.

## notifications.push_subscriptions

One device of one person (AC-1.3, AC-1.7).

| Column | Type | Rule |
| --- | --- | --- |
| `member_id` | uuid | → `identity.members` |
| `endpoint` | text | https, host on the push-service list (R10); unique among rows not deleted |
| `p256dh`, `auth` | text | the browser's keys, base64url |
| `label` | text | "iPhone", "Android", "Chrome on Windows"… (up to 60) |
| `last_used_at` | timestamptz | last successful send |
| `failed_at` | timestamptz, null | when the push service said it's gone; the row is soft-deleted then |

Signing out, turning off "this device", removal and a gone device soft-delete the row. Registering the same endpoint again restores it.

**One browser, two accounts** (T006, 0023): the address is unique among devices that are on, across everyone, and a second person who signs in on the same browser gets the same subscription from it. `notifications.take_over_device(endpoint, p256dh, auth)` (security definer) turns the first person's row off, only when the caller holds the same subscription: the address and both keys, which only that browser has. The device then follows whoever allowed notifications last.

## notifications.queue

One notification for one person: the outgoing queue and the in-app list (decision #7).

| Column | Type | Rule |
| --- | --- | --- |
| `member_id` | uuid | the recipient |
| `type` | text | `task_asked`, `task_answered`, `task_reminder`, `task_unassigned_soon`, `task_comment`, `event_reminder`, `going_shopping`, `bill_waiting`, `test`, `summary` (R6) |
| `actor_member_id` | uuid, null | who caused it (never the recipient, checked) |
| `subject_type` | text, null | `task`, `event`, `series`, `trip`, `bill_period` |
| `subject_id` | text, null | the subject's id (a bill period is `<bill id>:<month>`) |
| `params` | jsonb | the values the text needs (title as it was, amount in agorot, date, list name, start of a comment up to 100 characters) |
| `link` | text | a path inside Homi (starts with `/`, checked) |
| `actions` | text[] | from `accept`, `decline`, `take`, `done`, `paid`, `open_list`, `enter_amount` |
| `dedupe_key` | text, null | unique per `member_id` where set (R11) |
| `deliver_after` | timestamptz, null | when the phone notification may go; null = list only (type turned off) |
| `claimed_until` | timestamptz, null | the sender's two-minute claim (R4) |
| `sent_at` | timestamptz, null | every device has a result, or it went in a summary |
| `withdrawn_at` | timestamptz, null | no longer applies before it was sent (R5) |
| `read_at` | timestamptz, null | read in the list or by tapping |

Indexes:
- `(member_id, created_at desc)` for the list;
- `(member_id) where read_at is null` for the bell;
- `(deliver_after) where sent_at is null and withdrawn_at is null` for the sender;
- `(subject_type, subject_id) where sent_at is null` for withdraw.

The list shows rows of the last 90 days. Older rows stay, hidden.

## notifications.deliveries

One notification on one device (R4, FR-016).

| Column | Type | Rule |
| --- | --- | --- |
| `member_id` | uuid | the recipient, for the own-member policy |
| `queue_id` | uuid | → `queue` |
| `subscription_id` | uuid | → `push_subscriptions`; unique with `queue_id` |
| `sent_at` | timestamptz, null | |
| `attempts` | smallint | 0–5 |
| `next_attempt_at` | timestamptz, null | 1, 5, 15, 60 minutes after a failure |
| `last_error` | text, null | the status code and a short reason, never the payload |

## notifications.preferences

A type a person turned off (AC-5.1, AC-5.2). No row means on.

| Column | Type | Rule |
| --- | --- | --- |
| `member_id` | uuid | |
| `type` | text | a catalog type (not `test` or `summary`); unique with `member_id` among rows not deleted |
| `enabled` | boolean | |

## notifications.quiet_hours

One weekly quiet period (AC-5.3, R8). At most 10 per member, checked by a trigger and by the module.

| Column | Type | Rule |
| --- | --- | --- |
| `member_id` | uuid | |
| `start_day`, `end_day` | smallint, null | 0 (Sunday) – 6; both null = every day |
| `start_time`, `end_time` | time | different; with days, start and end may not be the same moment |

## tasks: reminders and house defaults (the reminders migration)

| Table | Column | Type | Rule |
| --- | --- | --- | --- |
| `tasks.tasks` | `reminder` | text | `none`, `at_time`, `hour_before` (appointments only), `day_before`, `two_days_before`, `week_before`; default `day_before` |
| | `remind_at` | timestamptz, null | worked out on every save (R9); null for an undated to-do or `none` |
| | `reminded_for` | timestamptz, null | the `remind_at` a reminder was sent or skipped for |
| `tasks.events` | `reminder`, `remind_at`, `reminded_for` | as above | `hour_before` for time-slot events only; default `day_before` |
| `tasks.series` | `reminder` | text | the template's, copied to each occurrence |
| `tasks.house_defaults` (new household table) | `task_reminder`, `event_reminder` | text | one row per house (unique `house_id`); no row = `day_before` for both |

Partial index: `tasks.tasks (remind_at) where remind_at is not null and remind_at is distinct from reminded_for and status not in ('done','cancelled') and deleted_at is null`; the same on events.

**Filling in existing rows** (AC-4.6):
- every task with a date, and every event, gets `day_before` and its `remind_at`;
- `reminded_for = remind_at` where that time has passed, so nothing old is sent.

## identity.setup_steps (0021)

- The step check becomes `step in ('you', 'members', 'money', 'shopping', 'notifications')`.
- The personal-step rule becomes `(step in ('you', 'notifications')) = (member_id is not null)`.

## platform.audit_log (0021)

A restrictive select policy:

```
table_name not like 'notifications.%'
or notifications.is_own_row(table_name, row_id)
```

`notifications.is_own_row` (security definer) looks the row up and compares its `member_id` with the reader's. The entry itself can't be used: an update's entry holds only the columns that changed, so `member_id` is usually not in it (T001).

Members still read their house's history; personal notification rows only their own (R10).

## Writing for someone else (0021, T003)

The own-member rules stop a person from writing, reading or changing another person's rows. Notifying someone else needs exactly that, so three security-definer functions do it, each with its own check. Each runs in the caller's transaction. A scheduled job (the service role) may use them for any house; a person only for their own house.

- `notifications.add_notification(recipient, type, actor, subject…, params, link, actions, dedupe_key, deliver_after)`: one row. It adds nothing (and answers false) for anyone not an active adult with a login in a house that isn't deleted (AC-3.11), or for a `dedupe_key` they already have (R11). A person may name only themself as the actor.
- `notifications.delivery_settings(members)`: each person's types turned off and quiet periods, so `enqueue` can set `deliver_after` (AC-5.2, AC-5.4). The app shows none of it.
- `notifications.withdraw_notifications(subject_type, subject_id, types)`: marks unsent rows withdrawn (R5, AC-5.6).

## Release switch

`insert into platform.release_switches (feature) values ('notifications')`, off. `FEATURES` gains `notifications`.

## What names a person (for the erasure spec)

- `push_subscriptions`, `queue` (as recipient), `deliveries`, `preferences` and `quiet_hours`: removed for good by `notifications.eraseMember`.
- `queue.actor_member_id` in others' rows: stays and reads "deleted member" through `identity.getMemberLabels`.
- `queue.params` of others' `task_comment` rows: the start of the erased person's comment is cleared too.
