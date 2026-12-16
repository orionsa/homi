# Data model: Tasks, events and calendar

The `tasks` schema (research R1). Every table is set up with `platform.enable_household_table` (spec 001): `id`, `house_id`, `created_at/by`, `updated_at/by`, `deleted_at/by`, row-level security for active members of the house, the audit trigger, and no hard delete. Every reference to another row of the house, members included, is a composite foreign key on `(house_id, id)` (decision #61). Times are `timestamptz` in UTC; dates are calendar days in the house's time zone.

Migrations: **0017_tasks.sql** (schema, tables, rules, the `tasks` switch), **0018_tasks_photos.sql** (photo tables, path functions, storage policies), **0019_tasks_occurrences_job.sql** (the daily job's `cron.schedule`). Each lands with the task that first needs it.

## tasks.series

A repeating task's rule and template (R5).

| Column | Type | Rule |
| --- | --- | --- |
| `frequency` | text | `daily` / `weekly` / `monthly` / `yearly` |
| `interval` | smallint | 1–99 ("every N") |
| `weekdays` | smallint[] | weekly only: 0 (Sunday) – 6, at least one, no repeats |
| `month_day` | smallint | monthly "on a date": 1–31 |
| `month_week` | smallint | monthly "nth weekday": 1–5 (with `month_weekday`) |
| `month_weekday` | smallint | 0–6 |
| `starts_on` | date | the first date |
| `ends_on` | date, null | "until a date", and set when "from now on" or deleting ends the series |
| `split_from` | uuid, null | → `series`: the series this one was split off by "from now on" (migration 0020), so a later "from now on" on an earlier date reaches it too |
| `end_count` | smallint, null | "after N times" (1–999) |
| `type` | text | `todo` / `appointment` (template) |
| `title`, `description`, `location` | text | as on `tasks` (template) |
| `start_time`, `end_time` | time, null | appointment template, in the house's zone |
| `for_whom` | uuid[] | template members, checked in the module (copied to each occurrence's `task_for_whom`) |
| `assignee_id` | uuid, null | the assignee when there is no rotation |
| `event_id` | uuid, null | template link to an event |

Checks: monthly has either `month_day` or (`month_week`, `month_weekday`), not both; weekly has weekdays; others have neither; `ends_on` no earlier than the day before `starts_on` ("from now on" on the first date); a to-do template has no times or location, an appointment template has a start time and `end_time > start_time`. (`ends_on` and `end_count` may both be set: ending a counted series "from now on" sets `ends_on`.)

## tasks.series_rotation

| Column | Type | Rule |
| --- | --- | --- |
| `series_id` | uuid | → `series` |
| `member_id` | uuid | → `identity.members`; an adult |
| `position` | smallint | 0, 1, 2…; unique per series among rows not deleted |

A removed member's rows are soft-deleted (R10). The `n`-th occurrence goes to position `n mod k` among the remaining rows, in order.

## tasks.series_acceptances

| Column | Type | Rule |
| --- | --- | --- |
| `series_id` | uuid | → `series` |
| `member_id` | uuid | → `identity.members` |

Unique `(series_id, member_id)`. Copied to the new series on "from now on".

## tasks.tasks

| Column | Type | Rule |
| --- | --- | --- |
| `type` | text | `todo` / `appointment` |
| `title` | text | 1–100 characters, trimmed |
| `description` | text, null | up to 2,000 |
| `location` | text, null | appointment only, up to 200 |
| `due_on` | date, null | to-do only |
| `starts_at` | timestamptz, null | appointment: required |
| `ends_at` | timestamptz, null | appointment: after `starts_at`; same day in the house's zone (module) |
| `status` | text | `open` / `waiting` / `accepted` / `done` / `cancelled` |
| `assignee_id` | uuid, null | → `identity.members`; an adult (module) |
| `assigned_by` | uuid, null | who set the current assignee |
| `declined_by` | uuid, null | who last declined; cleared when someone takes or assigns it |
| `decline_reason` | text, null | up to 200 |
| `status_before_done` | text, null | set while Done, for "Not done after all" |
| `done_at`, `done_by` | timestamptz, uuid, null | set while Done |
| `cancelled_at`, `cancelled_by` | timestamptz, uuid, null | set while Cancelled |
| `event_id` | uuid, null | → `events` |
| `series_id` | uuid, null | → `series` |
| `occurs_on` | date, null | the occurrence's date in its series |
| `occurrence_number` | integer, null | 0, 1, 2… in its series (rotation, "after N times") |
| `detached` | boolean | changed "just this one" (R5) |

Checks:
- `type = 'todo'` ⇒ `starts_at`, `ends_at`, `location` are null; `type = 'appointment'` ⇒ `starts_at` not null, `due_on` null.
- `status = 'open'` ⇔ `assignee_id is null` for statuses before Done; `waiting` and `accepted` have an assignee.
- `status = 'done'` ⇔ `done_at` and `done_by` set; `status = 'cancelled'` ⇔ `cancelled_at` set.
- `series_id` ⇔ `occurs_on` and `occurrence_number`; unique `(series_id, occurs_on)` among rows not deleted.

Indexes: `(house_id, status)`, `(house_id, assignee_id, status)`, `(house_id, due_on)`, `(house_id, starts_at)`, `(house_id, event_id)`.

### Status changes (research R2)

| From | Action | To |
| --- | --- | --- |
| Open | I'll take it / assign myself | Accepted |
| Open | assign another adult | Waiting |
| Waiting | the assignee accepts | Accepted |
| Waiting | the assignee declines | Open (`declined_by`, `decline_reason` set) |
| Waiting, Accepted | reassign to another adult | Waiting |
| Waiting, Accepted | reassign to myself | Accepted |
| Waiting, Accepted | remove the assignee | Open |
| Open, Waiting, Accepted | mark done | Done (`status_before_done` kept) |
| Done | not done after all | the status before |
| Open, Waiting, Accepted | cancel | Cancelled |
| Waiting, Accepted | the assignee is removed from the house | Open |

## tasks.task_for_whom

| Column | Type | Rule |
| --- | --- | --- |
| `task_id` | uuid | → `tasks` |
| `member_id` | uuid | → `identity.members`; any member, kids included |

Unique `(task_id, member_id)`. Changing "for whom" replaces the rows (the old ones are soft-deleted, for the audit log).

## tasks.comments

| Column | Type | Rule |
| --- | --- | --- |
| `task_id` | uuid | → `tasks` |
| `author_id` | uuid | → `identity.members`; the person writing it |
| `body` | text | 1–1,000 characters |
| `edited_at` | timestamptz, null | set on edit |

Row-level security: update (edit, delete) only by the author's own member row, on top of the house rule (AC-7.2).

## tasks.events

| Column | Type | Rule |
| --- | --- | --- |
| `title` | text | 1–100 |
| `kind` | text | `slot` / `all_day` / `days` |
| `starts_at`, `ends_at` | timestamptz, null | `slot`: start required, end optional and after it, same day (module) |
| `start_on`, `end_on` | date, null | `all_day`: `start_on`; `days`: both, `end_on > start_on` |
| `location` | text, null | up to 200 |
| `note` | text, null | up to 2,000 |

Check: each kind uses only its own columns. Index `(house_id, start_on)`, `(house_id, starts_at)`.

## tasks.event_participants

| Column | Type | Rule |
| --- | --- | --- |
| `event_id` | uuid | → `events` |
| `member_id` | uuid, null | → `identity.members`, kids included |
| `guest_name` | text, null | 1–60 |

Check: exactly one of `member_id` and `guest_name`. Unique `(event_id, member_id)` among rows not deleted.

## tasks.task_photos and tasks.event_photos

| Column | Type | Rule |
| --- | --- | --- |
| `task_id` / `event_id` | uuid | → `tasks` / `events` |
| `path` | text | `<house>/tasks/<task>/<random>.<webp\|jpg>` or `<house>/events/<event>/<random>.<webp\|jpg>`; unique |
| `size` | integer | bytes, ≤ 307,200 |

A trigger refuses an 11th photo not deleted on one task or event (AC-7.3). Removing is a soft delete; the file stays (R8).

### Storage (migration 0018)

- `tasks.photo_house(name)`: the house of a tasks or events path, or null.
- `tasks.may_read_photo(name)`: the reader is a member of that house.
- `tasks.may_upload_photo(name)`: the uploader is a member of that house, and the task or event in the path exists there and isn't deleted.
- Policies `photos_tasks_read` (select) and `photos_tasks_upload` (insert) on `storage.objects` for the `photos` bucket. No update or delete policy, as for identity's photos.

## Changes outside the schema

- **`platform.release_switches`:** a `tasks` row, off (0017).
- **`finance`:** no table change. `createExpense` takes an optional third argument, `{ source: "task", sourceId }`, from server code only; the existing `source_id_unless_manual` check already allows it (R9).
- **`identity`:** no change. Tasks calls `getMemberLabels`, `listActiveMemberIds` and `getCurrentMember`.
- **`cron.schedule`:** `tasks-occurrences` daily at 02:15 UTC (0019).

## Columns that name a person (for the erasure spec)

`created_by`, `updated_by`, `deleted_by` on every table; `tasks.assignee_id`, `assigned_by`, `declined_by`, `done_by`, `cancelled_by`; `series.assignee_id`, `for_whom`; `series_rotation.member_id`; `series_acceptances.member_id`; `task_for_whom.member_id`; `comments.author_id`; `event_participants.member_id`; `event_participants.guest_name` (a name typed in by hand).
