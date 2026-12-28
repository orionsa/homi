# Data model: Google Calendar sync

Three new tables in the `google` schema, one notification type and one release switch. `tasks` gains two reads and no table.

Each table is set up with `platform.enable_household_table` (spec 001): `id`, `house_id`, the audit columns, soft delete, house isolation, the audit trigger, no hard delete. References to rows of the house are composite keys on `(house_id, id)` (decision #61).

**Stricter than the house rule**, as spec 011's tables are:
- `calendar_connections` and `calendar_entries` are readable only by their own member; so is their history in the audit log (`google.is_own_row` gains both). The signed-in role can't write them directly.
- `calendar_tokens` can't be read or written by the signed-in role at all, and its history is shown to nobody.

## Migrations

Each lands with the task that first needs it. Numbers are the next free ones when the task is built: spec 012's T016 also adds one.

| Migration | What |
| --- | --- |
| `0045_google_calendar.sql` | the three tables, their rules and functions; `release_member` also ends the calendar connection; `release_house`; the `calendar` switch, off |
| `0046_calendar_sync_job.sql` | the schedule of `google-calendar-sync`, every 5 minutes |
| `0047_calendar_notification.sql` | the type `calendar_sync_stopped`; a notification can be about a `calendar` |
| `0048_google_erase_calendar.sql` | `google.erase_member` covers the three tables |

All of them only add, or replace a function with one that does more, so the code running during a deploy keeps working.

## google.calendar_connections

One adult's permission for Homi to keep its own calendar in their Google account.

| Column | Type | Rule |
| --- | --- | --- |
| `member_id` | uuid | → `identity.members` (composite key) |
| `google_email` | text | the connected account; shown only to this adult |
| `connected_at` | timestamptz | |
| `syncs_from` | date | the day they connected, in house time (AC-1.4) |
| `calendar_id` | text, null | Google's id of the "Homi" calendar; null until it's made |
| `last_synced_at` | timestamptz, null | the last complete sync (AC-1.6) |
| `synced_fingerprint` | text, null | what the last complete sync matched (research R3) |
| `failing_since` | timestamptz, null | the first failure in a row; null when the last sync worked |
| `told_at` | timestamptz, null | when the adult was told of this outage; cleared with `failing_since` |
| `last_error` | text, null | a short code (`http_503`, `timeout`), never Google's text |
| `claimed_until` | timestamptz, null | a sync or removal is going (research R4) |
| `ended_at` | timestamptz, null | null while active |
| `ended_reason` | text, null | `disconnected`, `replaced`, `left`, `removed`, `house_deleted`, `access_lost`, `calendar_gone` |
| `removal` | text, null | `pending`, `done`, `gave_up`; null when there's no calendar to remove |
| `removal_until` | timestamptz, null | 24 hours after `ended_at`, while `pending` |
| `erase_when_removed` | boolean | default false; the person erased their account (research R9) |

- One active connection per member: a unique index on `member_id` where `ended_at is null and deleted_at is null`.
- `ended_at` and `ended_reason` are set together. `removal` is only on an ended connection.

**States**

```text
            connect
               │
               ▼
   active, no calendar yet ──► active, synced ◄──► active, failing (told after 24 h)
               │                    │                     │
               └────────────┬───────┴─────────────────────┘
                            │
        ┌───────────────────┴─────────────────────┐
        ▼                                         ▼
ended: access_lost, calendar_gone       ended: disconnected, replaced, left,
token emptied at once                   removed, house_deleted
                                                  │ a calendar was made
                                                  ▼
                                        removal pending ──► done, or gave_up after 24 h
                                                            (token emptied either way)
```

## google.calendar_tokens

The encrypted refresh token, one row per connection; the same shape and rules as `google.drive_tokens` (spec 011).

| Column | Type | Rule |
| --- | --- | --- |
| `connection_id` | uuid | → `google.calendar_connections`, unique |
| `secret` | bytea, null | key version, IV, tag, ciphertext |
| `cleared_at` | timestamptz, null | set exactly when `secret` is null |

- An active connection has a secret. An ended one has it only while its removal is `pending`.
- Its audit trigger writes `[secret]`: `google.write_token_audit` takes the table's name from the trigger, instead of naming `drive_tokens`.

## google.calendar_entries

One appointment or event in one adult's "Homi" calendar.

| Column | Type | Rule |
| --- | --- | --- |
| `member_id`, `connection_id` | uuid | → the connection (composite key with `house_id`, so always the same adult's) |
| `source_type` | text | `task`, `event` |
| `source_id` | uuid | the task's or event's id: a plain id, since foreign keys don't cross modules |
| `google_event_id` | text | 32 characters `[0-9a-f]`, random, saved before Google is called (research R5) |
| `last_day` | date | the last day sent; finds the entries now in the past that must be kept (research R3) |
| `sent_hash` | text, null | what Google confirmed; null while the answer isn't known |

- One live entry per thing: a unique index on `(connection_id, source_type, source_id)` where `deleted_at is null`.
- Removing an entry soft-deletes its row once Google confirms. A later one is a new row with a new Google id.
- **Up to date** (spec, Key Entities) means `sent_hash` equals the hash of what should be there.
- No title, time or location is stored here.

## Functions in the database

| Function | Who may call it | What |
| --- | --- | --- |
| `google.calendar_connection_for(email)` | the adult, for themself | waits for their turn, and says which connection the new token is for, before it's encrypted for that one: the active one for the same account, otherwise a new id |
| `google.connect_calendar(connection, email, secret)` | the adult, for themself | ends or refreshes the current connection and saves the new one with its token (research R2) |
| `google.disconnect_calendar()` | the adult, for themself | ends their connection, with removal `pending` if a calendar was made |
| `google.release_member(member)` (changed) | the member, or an admin of the house | also ends the calendar connection: `left` or `removed` |
| `google.release_house()` | an admin, for their own house | ends every calendar connection of the house: `house_deleted`. It locks every adult, connected or not, so nobody finishes connecting while the house is being deleted |
| `google.erase_member(member)` (changed) | the service role | deletes the three tables' rows and their audit entries, except a connection with a pending removal, which gets `erase_when_removed` and keeps its token |
| `google.erase_removed_calendar(connection)` | the service role | deletes such a connection for good, with its token and audit entries, once its removal is `done` or `gave_up` |

The sync and the removal write as the service role, only from the module's own sync code.

## Reads in tasks

Both answer for the signed-in adult only, and take `{ from, keep }`: the first day, and the ids of older things that already have an entry.

- **`listForPersonalCalendar`**: each thing's `source`, `id`, `title`, `location`, its times or days, and `savedAt`.
- **`personalCalendarFingerprint`**: one hash of the same rows and the house's time zone, worked out in the database. A test keeps the two in agreement: whatever changes one changes the other.

## Notifications

`calendar_sync_stopped` (research R8): to the connection's member only; no values; link `/profile/google-calendar`; no buttons; about the connection (`subject_type` `calendar`). Its switch is `calendar`. Dedupe key: the connection's id, the reason, and when the failure began. Withdrawn when a sync works again or the adult connects again.

## Release switch

`calendar`, off, added to `FEATURES`. It needs `tasks`.
