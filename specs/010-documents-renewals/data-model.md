# Data model: Documents and renewals

## Schemas and migrations

The `documents` schema is new (research R1). This spec also adds two columns in `tasks`, one notification type and two buttons in `notifications`, one bucket in storage, and one release switch in `platform`.

Every new table is set up with `platform.enable_household_table` (spec 001). That gives it:
- `id`, `house_id`, `created_at/by`, `updated_at/by`, `deleted_at/by`;
- row-level security for the house's active members;
- the audit trigger;
- no hard delete. The one exception is `documents.eraseMember`, the erasure path, which runs as the service role.

References to other rows of the house use composite keys on `(house_id, id)` (decision #61). References to other modules' rows are plain ids with no foreign key (architecture, boundary rule 2).

Migrations, each landing with the task that first needs it:
- **0035_documents.sql**: the schema and both tables, their checks and policies, the `documents` bucket with its upload and read rules, the `documents` release switch (off);
- **0036_tasks_renewals.sql**: `renewal_document_id` and `renewal_kind` on `tasks.tasks`;
- **0037_renewal_notification.sql**: `notifications.is_type` gains `renewal_coming_up`; the queue's `actions` check gains `snooze_day` and `snooze_week`;
- **0038_documents_renewals_job.sql**: `cron.schedule` for `documents-renewals` (hourly at minute 35).

## documents.documents

One thing the house keeps that expires (AC-1.1).

| Column | Type | Rule |
| --- | --- | --- |
| `name` | text | 1–80 characters after trimming |
| `type` | text | `insurance`, `warranty`, `car_test`, `licence`, `passport`, `id_card`, `other` |
| `member_id` | uuid, null | → `identity.members` (composite key); kids included |
| `car_label` | text, null | 1–40 characters after trimming |
| `expires_on` | date | the last day it's valid, in the house's calendar |
| `lead_days` | smallint | 1–180, default 30 (AC-1.8) |
| `notes` | text, null | up to 1,000 characters |
| `file_path` | text, null | a path in the `documents` bucket under this house and document (R7) |
| `file_name` | text, null | the file's original name, up to 120 characters, for the download |
| `file_size` | integer, null | bytes, at most 3,145,728 |
| `recurring_expense_id` | uuid, null | a bill in `finance.recurring_expenses`; plain id, checked by the module (R8) |
| `renewal_task_id` | uuid, null | the task made for its latest renewal; plain id (R2) |
| `renewal_for` | date, null | the expiry date that task was made for (R2) |

Checks:
- **One owner at most:** `member_id is null or car_label is null` (AC-1.3).
- **No file on ID documents:** `type not in ('passport', 'id_card', 'licence') or file_path is null` (AC-2.2).
- **A file's three columns go together:** all null or all set.
- **The file belongs here:** `file_path` starts with `<house_id>/documents/<id>/`.

Indexes:
- `(house_id, expires_on) where deleted_at is null`, for the list and the job;
- `(house_id, recurring_expense_id) where deleted_at is null and recurring_expense_id is not null`, for a bill's documents;
- `(house_id, member_id)`, for filters and erasure.

**Changes and deleting:** an ordinary update, audited. Deleting is a soft delete (AC-6.2). Restoring clears `deleted_at` and `renewal_for` (R2).

## documents.renewal_snoozes

One "remind me later" from one adult (research R6).

| Column | Type | Rule |
| --- | --- | --- |
| `member_id` | uuid | → `identity.members`; who snoozed |
| `document_id` | uuid | → `documents.documents` (composite key) |
| `task_id` | uuid | the renewal task; plain id |
| `remind_at` | timestamptz | 09:00 house time, 1 or 7 days after the tap |
| `sent_at` | timestamptz, null | when the job handled it, sent or not |

- **Index:** `(remind_at) where sent_at is null and deleted_at is null`, for the job.
- **One waiting snooze per person and task:** unique `(member_id, task_id) where sent_at is null and deleted_at is null`. A new tap soft-deletes the earlier one and adds its own.
- **Only its owner:** a restrictive policy for select, insert and update, `member_id = platform.current_member_id()`, as notifications' tables have (spec 008, R10). The job runs as the service role.

## tasks.tasks (two new columns)

| Column | Type | Rule |
| --- | --- | --- |
| `renewal_document_id` | uuid, null | the document it renews; plain id (R3) |
| `renewal_kind` | text, null | `renew`, `car_test` or `warranty`; set exactly when `renewal_document_id` is |

- **Index:** `(house_id, renewal_document_id) where renewal_document_id is not null`, for a document's past renewals.
- **The kind comes from the document's type:** `car_test` → `car_test`, `warranty` → `warranty`, every other type → `renew`.
- **Nothing else in tasks changes.** A renewal task is an ordinary to-do: type `todo`, `due_on` the expiry date, open with no assignee, the house's default reminder, for-whom the document's member.

## Notifications

`renewal_coming_up` joins the catalog (research R5):

| Type | Recipients | Subject | Params | Buttons | Feature |
| --- | --- | --- | --- | --- | --- |
| `renewal_coming_up` | every adult (but the actor); after a snooze, the one who snoozed | `task`, the renewal task | `name`, `kind`, `expiresOn` (date), `owner` (member's name, car label, or null) | `take`, `snooze_day`, `snooze_week` (a snooze button left out within its time of the expiry, AC-9.5) | `documents` |

- **Dedupe keys:** `renewal:<task id>:coming-up` for the first; `renewal:<task id>:snooze:<snooze id>` for each return.
- **Withdrawn:** `renewal_coming_up` joins tasks' "asking" list (taken, assigned) and "all about it" list (done, cancelled, deleted) (spec 008, R5).

## Storage: the `documents` bucket

| Setting | Value |
| --- | --- |
| Public | no |
| Size limit | 3 MB |
| Types | `application/pdf`, `image/webp`, `image/jpeg` |
| Path | `<house id>/documents/<document id>/<random>.<pdf\|webp\|jpg>` |
| Insert | `documents.may_upload_file(name)`: an active member of the house; a live document there that isn't an ID document |
| Select | `documents.may_read_file(name)`: an active member of the house; the path is a live document's current `file_path` |
| Update, delete | nobody (files are only added); erasure uses the service role |

## Release switch

`platform.release_switches` gains `documents`, off in production. `src/lib/release-switches.ts` `FEATURES` gains `"documents"`.

## State: where a renewal stands

Worked out on every read (research R2), never stored, by `rules/renewal-state.ts`:

```text
                     ┌──────── window starts (job from 09:00, or a save inside it) ──┐
  Later ─────────────┘                                                               ▼
    ▲                                                                              Open
    │  new date entered ("Renewed until?", or a direct change, AC-5.4)               │
    ├────────────────────── Waiting for a new date ◄── task done, date skipped ─────┤
    │                                                                               │
    └── "Create the renewal task again" / restore ◄── Cancelled ◄── task cancelled ─┘
                                                                   or deleted
```

Grouping in the list (AC-3.1), by dates only: **Expired** when the expiry date is before today; **Renew soon** when today is on or after `expires_on − lead_days`; **Later** otherwise.
