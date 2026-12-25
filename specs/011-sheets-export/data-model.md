# Data model: Export money to Google Sheets

## Schemas and migrations

The `google` schema is new (research R1). This spec also adds one notification type in `notifications` and one release switch in `platform`. Finance gains a read, not a table.

Every new table is set up with `platform.enable_household_table` (spec 001). That gives it:
- `id`, `house_id`, `created_at/by`, `updated_at/by`, `deleted_at/by`;
- row-level security for the house's active members;
- the audit trigger;
- no hard delete. The one exception is `google.eraseMember`, the erasure path, which runs as the service role.

**Two tables get stricter rules** than the house's members:
- `drive_connections`, `spreadsheets` and `export_runs` are readable only by their own member (an own-member policy, as notifications' tables). The house's other adults don't see each other's Google accounts or spreadsheets.
- `drive_tokens` isn't readable by the signed-in role at all (research R4).

**The audit log follows the same rule:** a restrictive policy on `platform.audit_log` (`google.is_own_row`, as notifications have) shows the first three tables' history only to their own member, and the token table's to nobody. Otherwise another adult could read a Google address there.

References to other rows of the house use composite keys on `(house_id, id)` (decision #61).

Migrations, each landing with the task that first needs it:
- **0040_google.sql**: the schema, its four tables, checks, policies and functions; the token table's own audit trigger; the `export` release switch (off);
- **0041_sheets_export_notification.sql**: `notifications.is_type` gains `sheets_export_failed`, and a notification can be about a `spreadsheet` (`queue.subject_type`), so a waiting one can be withdrawn;
- **0042_sheets_refresh_job.sql**: `cron.schedule` for `google-sheets-refresh` (hourly at minute 45);
- **0043_google_erase_member.sql**: `google.erase_member(member uuid)`, service role only.

## google.drive_connections

One adult's permission for Homi to use the Drive files it creates (AC-1.2).

| Column | Type | Rule |
| --- | --- | --- |
| `member_id` | uuid | → `identity.members` (composite key); an adult |
| `google_email` | text | the connected Google account's address, from the `email` scope; shown on the export screen |
| `connected_at` | timestamptz | |
| `ended_at` | timestamptz, null | set when the connection ends; null while it's active |
| `ended_reason` | text, null | `disconnected`, `left`, `removed`, `access_lost` |

- At most one active connection per member: a unique index on `member_id` where `ended_at is null and deleted_at is null`.
- Connecting again after an end makes a new row; the old one stays, ended.
- Own-member policy: select for the member themself; inserts and updates only through the module's commands.

## google.drive_tokens

The encrypted refresh token of a connection (research R4). One row per connection.

| Column | Type | Rule |
| --- | --- | --- |
| `connection_id` | uuid | → `google.drive_connections` (composite key), unique |
| `secret` | bytea, null | key version (1 byte), IV (12), tag (16), ciphertext; null once the connection ended |
| `cleared_at` | timestamptz, null | when `secret` was emptied |

- `revoke all on google.drive_tokens from authenticated, anon`. Read only by:
  - `google.my_drive_token()` (security definer): the caller's own active connection's `secret`, in their current house, or nothing;
  - the service role (the nightly job).
- Written only through `google.save_drive_token(connection uuid, secret bytea)` (security definer; the caller's own connection only; a null `secret` empties it, and an ended connection accepts nothing else), by `google.release_member(member uuid)` (security definer; an admin of the house, or the member themself), which empties it when someone leaves or is removed, and by the job when access is lost.
- **Its own audit trigger,** `google.write_token_audit()`. It's `platform.write_audit_log`'s entry with `secret` replaced by `"[secret]"` in both before and after. So every change is logged, and no value ever is. An emptied secret is logged as null.

## google.spreadsheets

A spreadsheet Homi made for an adult (AC-1.4).

| Column | Type | Rule |
| --- | --- | --- |
| `member_id` | uuid | → `identity.members` (composite key) |
| `connection_id` | uuid | → `google.drive_connections` (composite key with `house_id` and `member_id`, so it's always the same adult's): the account it lives in |
| `google_file_id` | text | Google's id; 20–100 characters `[A-Za-z0-9_-]` |
| `language` | text | `he`, `en`: the adult's language when it was made; refreshes keep it |
| `keep_up_to_date` | boolean | default false |
| `last_refreshed_at` | timestamptz, null | the last successful export or refresh |
| `last_result` | text | `ok`, `temporary_failure`, `gone`, `access_lost` |
| `failed_nights` | smallint | 0–3; back to 0 after a success |
| `stopped_at` | timestamptz, null | when Homi turned "Keep it up to date" off itself (AC-4.1, AC-4.2) |

- **The latest spreadsheet** is the newest row of the member's active connection that isn't deleted. "Keep it up to date" can be on only for it, and moves over to a new export in the transaction that saves it (AC-3.9).
- **At most one kept up to date per member:** a unique index on `member_id` where `keep_up_to_date and deleted_at is null` (AC-3.6: one per adult, not per house).
- Its address is built from `google_file_id`; it isn't stored.
- Own-member policy, as above.

## google.export_runs

One export or refresh (AC-1.7, AC-3.7).

| Column | Type | Rule |
| --- | --- | --- |
| `member_id` | uuid | → `identity.members` (composite key) |
| `spreadsheet_id` | uuid, null | → `google.spreadsheets`; null until an export has made one |
| `kind` | text | `export`, `refresh` |
| `started_at` | timestamptz | |
| `finished_at` | timestamptz, null | |
| `result` | text | `running`, `ok`, `temporary_failure`, `gone`, `access_lost`, `failed` |
| `months` | smallint, null | how many month tabs were written |
| `error_code` | text, null | a short code (`http_503`, `timeout`, `storage_quota_exceeded`, …), never Google's message text or any value |

- **One running run per member:** a unique index on `member_id` where `result = 'running'`. A run that has been running for more than 10 minutes is marked `failed` by the next start or by the job (research R8).
- Own-member policy, as above.

## The house's first month

Not stored. `finance.getMonthsForExport` returns `firstMonth` (research R7), the same value as the dashboard's trend. "Export now" is offered only when it isn't null (AC-1.5).

## Notifications

`sheets_export_failed` (research R10):
- **Who gets it:** the spreadsheet's member only.
- **Values:** none besides the link, `/money/export`.
- **Buttons:** none.
- **About:** the spreadsheet (`subject_type` `spreadsheet`, its id).
- **Dedupe key:** `sheets_export_failed:<spreadsheet id>:<last result>:<the moment it stopped, or of the 3rd failed night's refresh>`.
- **Its switch:** `export`, with `FEATURE_OF` in the catalog.
- **Withdrawn when:** the adult turns "Keep it up to date" back on, or exports again, or a later refresh works.

## Release switch

`export`, added to `FEATURES` in `src/lib/release-switches.ts` and as a row, off, in 0040.

While `export` is off in production:
- no Money settings link, no delete-house offer, no notification setting;
- `/money/export` and `/google/*` answer page-not-found;
- the job does nothing.

It needs `finance` (money) and, for the notification, `notifications`.

## Erasure

`google.erase_member(member uuid)`, service role only, in migration 0043. It sets `platform.erasing`, then removes for good:
- the person's tokens, connections, spreadsheets' records and runs;
- the audit entries of those rows;
- their `sheets_export_failed` notifications, through `notifications.eraseMember` as today.

The spreadsheets in their Google Drive aren't Homi's, and stay (AC-6.4). The account-erasure runbook gets a section "What google already does (spec 011)".
