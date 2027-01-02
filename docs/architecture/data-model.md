# Data model

The tables behind Homi, one Postgres schema per module. This is the design-level model: exact columns, types and indexes are fixed in each feature's plan and its migrations. Product behaviour behind each table is in `docs/product/`.

## Change log

- 2026-11-30: First version.
- 2026-12-04: platform: `sign_in_failures` (Homi's own sign-in limit, decision #44).
- 2026-12-04: finance: `tags`, `expense_tags` and `refunds` (product: tags on expenses and refunds linked to an expense).
- 2026-12-07: identity for spec 002: house emoji and cover photo; member birth date, who removed them and why; `invites` stores only the token's hash; new `setup_steps`; `platform.house_creators` (the allowlist). Exact rules: [spec 002 data-model.md](../../specs/002-houses-and-members/data-model.md).
- 2026-12-07: `identity.accept_invite` gives a joiner who chose no colour the lowest one no active member of the house uses (migration 0011, spec 002 T012).
- 2026-12-08: finance fixed for spec 003 (plan): categories by default key; `expense_months.refunded` and the commit-time check; bill periods worked out instead of stored ahead; covered months on expenses; `resumes_on` for restored bills and income; composite keys inside the house; setup step `money`. Exact rules: [spec 003 data-model.md](../../specs/003-money/data-model.md).
- 2026-12-12: shopping for spec 005 (plan): "cycles" are now `trips` and `trip_items`, the word the spec and screens use; names with a `name_key`; going-shopping columns; the trip keeps the ids of its expenses; setup step `shopping`. Exact rules: [spec 005 data-model.md](../../specs/005-shopping/data-model.md).
- 2026-12-12: shopping schema built (spec 005, T002, migrations 0014 and 0015): the four tables, their rules, `shopping.add_main_list` for the Supermarket list, setup step `shopping`, switch `shopping`. `name_key` is a generated column (`lower(name)`) rather than a trigger.
- 2026-12-13: Migration 0016 (spec 005, T003): `shopping.announce_change` on trips and trip items, and the `realtime.messages` policy letting only a house's members receive its `shopping:<house>` announcements.
- 2026-12-14: tasks schema for spec 007 (plan): no reminder or renewal columns yet; rotation as its own table; `task_files` / `event_files` become `task_photos` / `event_photos`; `task_comments` becomes `comments`; declined by, status before done, cancelled at, detached and occurrence number on tasks; event kinds. Exact rules: [spec 007 data-model.md](../../specs/007-tasks-events/data-model.md).
- 2026-12-16: notifications schema for spec 008 (plan): `deliveries` per device; quiet periods by day and time; the text written when shown, from the type and its values; own-member rules on every table and on the audit log; tasks gain reminder columns and `house_defaults`; setup step `notifications`. Exact rules: [spec 008 data-model.md](../../specs/008-notifications-today/data-model.md).
- 2026-12-17: notifications can be written for someone else (spec 008, T003, migration 0021): `add_notification`, `delivery_settings` and `withdraw_notifications` are security-definer functions with their own checks, because the own-member rules stop a person from writing another person's rows.
- 2026-12-17: notifications schema built (spec 008, T001, migration 0021): the five tables, their rules, the own-member rules, setup step `notifications`, switch `notifications`. The audit log's rule looks the row up (`notifications.is_own_row`) instead of reading `member_id` from the entry, because an update's entry holds only the columns that changed.
- 2026-12-18: finance for spec 009 (plan): `budgets` gets a nullable amount (empty = no budget from that month on), one row per category and starting month; `budget_alerts_sent` is keyed by category, month and threshold instead of budget; the dashboard stores nothing; notifications gain the `budget_alert` type. Exact rules: [spec 009 data-model.md](../../specs/009-finance-dashboard/data-model.md).
- 2026-12-17: migration 0030 brings `homi-test` up to the final 0021 (four functions and the queue's link check it lacked); production and local databases are unchanged (decision #87).
- 2026-12-17: erasing removes the person's notification audit entries and clears their comment start from others' entries; the erasing window is only for the database owner's functions (migration 0029, decision #86).
- 2026-12-17: removed and erased members (spec 008, T016, migration 0028): `notifications.release_member` (an admin of the house, or the member leaving: withdraws their unsent notifications and turns their devices off) and `notifications.erase_member` (service role only: removes their notification data for good). `platform.block_hard_delete` lets a delete through only while `platform.erasing` is set (decision #85).
- 2026-12-17: the `tasks-reminders` schedule (spec 008, T014, migration 0027): every 5 minutes.
- 2026-12-17: reminders (spec 008, T013, migration 0026): `reminder`, `remind_at` and `reminded_for` on `tasks.tasks` and `tasks.events`, `reminder` on `tasks.series`, the new household table `tasks.house_defaults` (one row per house), and the reminders job's partial indexes. Existing tasks with a date and every event got "1 day before"; times already passed are marked handled.
- 2026-12-17: the `tasks-unassigned-soon` schedule (spec 008, T011, migration 0025): hourly at minute 20.
- 2026-12-17: the `finance-bills-waiting` schedule (spec 008, T010, migration 0024): hourly at minute 25.
- 2026-12-17: one browser used by two accounts (spec 008, T006, migration 0023): `notifications.take_over_device` turns the other person's device off when the caller holds the same subscription (address and both keys), so a device follows whoever allowed notifications last.
- 2026-12-19: `finance.categories.color` is 1–24 and unique per house among categories not deleted (migration 0033, decision #91); `notifications.queue` announces each row added, read, withdrawn or removed on its person's Realtime channel (migration 0034, decision #92).
- 2026-12-19: documents planned (spec 010, plan): `documents.documents` and `documents.renewal_snoozes`, two renewal columns on `tasks.tasks`, the `documents` bucket (migrations 0035–0038, not yet built).
- 2026-12-22: google, new for spec 011: `drive_connections`, `drive_tokens`, `spreadsheets`, `export_runs` (plan; decisions #97–#101).
- 2026-12-25: `identity.houses.look` (`ocean` or `night`; every house starts on `ocean`), a second `identity.create_house` that takes it, the switch `look`, and a rule that lets signed-out visitors read that one switch's name and value (spec 012, T012, migration 0044; decision #104). No code reads them until T013.
- 2026-12-26: google, planned for spec 013: `calendar_connections`, `calendar_tokens`, `calendar_entries` (plan; decisions #107–#109; not yet built).
- 2026-12-26: google, built with spec 013 T001: `calendar_connections`, `calendar_tokens` and `calendar_entries` (migration 0045), with the `calendar` release switch. No signed-in person writes them directly: connecting and disconnecting go through the schema's own functions.
- 2026-12-26: Calendar sync's later migrations (spec 013, T008–T013): the job's timer (0046); the `calendar_sync_stopped` notification type, about a `calendar` (0047); and `google.erase_member` for the calendar's tables, with `google.erase_removed_calendar` for a connection that waited for its calendar's removal (0048).
- 2027-01-02: assistant, new for spec 016: `house_settings`, `telegram_links`, `connect_links`, `messages`, `message_results`, `open_questions`, with the `assistant` release switch (migration 0051; decisions #117–#122).

## Conventions (every table)

| Rule | How |
| --- | --- |
| IDs | `id uuid primary key default gen_random_uuid()` |
| House isolation | `house_id uuid not null` referencing `identity.houses`, plus RLS policies limiting rows to members of that house |
| Soft delete | `deleted_at timestamptz`, `deleted_by uuid` (member). Queries exclude deleted rows by default; nothing is physically deleted |
| Audit columns | `created_at`, `created_by`, `updated_at`, `updated_by` (members) |
| Audit log | A trigger writes every insert, update and soft delete to `platform.audit_log` |
| Money | `bigint` agorot (₪12.50 = `1250`). Never `numeric` floats or `real` |
| Time | `timestamptz` for moments; `date` for all-day dates and months (first day of month); interpreted in the house time zone |
| People | Rows point to **members** (`identity.members`), not login accounts, so kids work everywhere |
| Enums | Postgres enums or `check` constraints, named in the plan |

## identity

| Table | Key fields |
| --- | --- |
| `houses` | name, emoji, cover photo path, accent colour, look (`ocean` / `night`), time zone (default `Asia/Jerusalem`), digest day and time |
| `members` | house, `user_id` (Supabase auth user; null for kids), display name, photo path, colour, role (`admin` / `adult` / `kid`), birth date (kids only), language (`he` / `en`), theme preference, removed at, removed by, removed reason (`removed` / `left` / `house_deleted`) |
| `invites` | house, token hash (SHA-256; the token itself is never stored), created by, expires at (7 days), cancelled at and by, used at and by |
| `setup_steps` | house, step (`you` / `members` / `money`; later specs add theirs), member (for personal steps), finished at |

Rules: a login user belongs to at most one non-removed member (one house per user in phase 1). A house always has at least one admin, checked by the database under a lock on the house (`keep_an_admin`). Who may change which member is a database trigger (`check_member_change`). Creating a house, joining one and restoring one go through database functions, because the person isn't a member yet (spec 002, research R2).

`platform.house_creators` (not a household table): the email addresses allowed to create a house, edited by the product owner in the Supabase dashboard ([house-creators runbook](../runbooks/house-creators.md)).

## tasks

| Table | Key fields |
| --- | --- |
| `series` | repeat rule (frequency, interval, weekdays, month day or nth weekday, starts on, ends on / after a count), template fields (type, title, description, location, start and end time, for whom, event), assignee when there is no rotation |
| `series_rotation` | series, member, position (the rotation order; a removed member's row is soft-deleted) |
| `series_acceptances` | series, member |
| `tasks` | type (`appointment` / `todo`), title, description, location, starts at + ends at (appointment) or due date (to-do), assignee (nullable), assigned by, status (`open` / `waiting` / `accepted` / `done` / `cancelled`), declined by + decline reason, status before done, done at + by, cancelled at + by, event (nullable), series + occurrence date + occurrence number (nullable), detached ("just this one") |
| `task_for_whom` | task, member (kids included) |
| `comments` | task, author member, body, edited at |
| `task_photos` | task, storage path, size |
| `events` | title, kind (`slot` / `all_day` / `days`), starts at + ends at (slot) or start date + end date (all day / days), location, note |
| `event_participants` | event, member (nullable), guest name (nullable); exactly one of the two |
| `event_photos` | event, storage path, size |

Reminders (spec 008): tasks and events have `reminder` (none, at the time, 1 hour before for a time, 1/2/7 days before), `remind_at` (when it comes, worked out by the tasks module on every save; 09:00 house time for dates without a time) and `reminded_for` (the time it was sent or skipped for); a series has the `reminder` its occurrences copy; `house_defaults` holds the house's defaults for new tasks and events. Exact rules: [spec 008 data-model.md](../../specs/008-notifications-today/data-model.md).

Renewal columns (spec 010): `renewal_document_id` (plain id) and `renewal_kind` (`renew` / `car_test` / `warranty`) on `tasks`; a renewal task is otherwise an ordinary to-do. Files other than photos come only on documents, not on tasks. Exact rules: [spec 007 data-model.md](../../specs/007-tasks-events/data-model.md).

How repeating tasks work:

- Each occurrence is a real `tasks` row, made up to 60 days ahead when the series is saved and by a daily job; the calendar works out later dates from the rule.
- "Just this one" edits that single row and marks it detached.
- "From now on" ends the old series the day before and starts a new series (`split_from` names the old one); later occurrences move to it, and so do the kept occurrences of any series split off later, which ends before it starts.
- Rotation: the n-th occurrence goes to the member at position n mod k among the members still in the rotation. If that member has a `series_acceptances` row, the occurrence starts as `accepted`; otherwise `waiting`.

## finance

| Table | Key fields |
| --- | --- |
| `categories` | default key (nullable; its name is translated) or the house's own name, emoji, colour (1–24, one per category in the house, so at most 24 not deleted; decision #91), sort order, hidden. Seeded per house from the default list by `finance.add_default_categories` |
| `stores` | name (unique in the house, ignoring case), hidden |
| `expenses` | amount, category, is must, paid on (date), paid by, payment method, description, store (nullable), source (`manual` / `shopping` / `task` / `recurring`) + source id (a recurring period for `recurring`), covers from + covers months (nullable, for an expense spread over months) |
| `expense_months` | expense, month (first day), amount, refunded (this month's share of the expense's refunds) |
| `expense_for_whom` | expense, member (saved in phase 1, shown in phase 2) |
| `recurring_expenses` | name, frequency (`monthly` / `bimonthly` / `yearly`), counting mode (`paid_month` / `spread`), spread side (`before` / `from_payment`), fixed amount (bool), first due on, ends on (nullable), resumes on (nullable, set on restore) |
| `recurring_expense_versions` | recurring expense, effective from (a due month), amount per payment, category, is must, payer, payment method |
| `recurring_periods` | recurring expense, due month (unique per bill), status (`expected` / `confirmed`), expense (set when confirmed), "just this one" amount, category, is must, payer, payment method. Only periods that differ from the bill; soft-deleted = skipped |
| `incomes` | member (nullable = household), name, starts month, ends month, resumes month |
| `income_versions` | income, effective month, monthly amount |
| `income_entries` | member (nullable), month, received on, amount, description, source (`recurring` / `one_off`), income (nullable; unique with month) |
| `tags` | name (unique in the house, ignoring case), archived at (nullable) |
| `expense_tags` | expense, tag |
| `refunds` | expense, amount, received on (date), description |
| `budgets` | category, starts on (a month), monthly amount (empty = no budget from that month on); one live row per category and month |
| `budget_alerts_sent` | category, month, threshold (80 / 100); unique, so each is sent once |

**`expense_months` is the heart of finance.** Every expense has one row per month it counts in:

- Counted in the month paid: one row.
- Electricity of ₪900 covering January–February: two rows of ₪450.
- Amounts that don't split evenly put the remainder agora in the first month, so rows always sum to the expense.

**Refunds count in their expense's months, not the month they arrive.** A refund lowers the expense's month rows (`refunded`): all of it in the one month for an expense counted when paid, and in proportion for an expense spread over several months. Each month's share is rounded down, and the agorot left over go one each to the months that were rounded down, earliest first, so no month goes below zero ([spec 003 research R3](../../specs/003-money/research.md)). The refunds of an expense never add up to more than the expense. A refund has no category or tags of its own: it uses its expense's, so they can't disagree.

**Checked at commit:** a deferred constraint trigger, `finance.check_expense_months`, refuses any transaction that leaves an expense whose month rows don't add up to its amount, or whose `refunded` values don't add up to its refunds.

**Bill periods are worked out, not stored ahead.** A bill's periods (due dates, months covered, expected amount or estimate) are computed from the bill and its versions whenever they're needed. A period gets a `recurring_periods` row only when it is confirmed, skipped or changed "just this one" (spec 003 research R5, decision #58).

A month's total is `expense_months` (amount minus refunded) plus the parts of unconfirmed, not-skipped periods that cover the month, once the month has begun. Fixed bills' parts are marked "expected", variable bills' "estimate". Confirming a period creates the real expense and its month rows, and the expected or estimated part drops out.

**References stay inside the house:** every reference from a finance row to another house row (category, store, tag, expense, bill, income, members) is a composite foreign key on `(house_id, id)`; `identity.members` has a unique `(house_id, id)` for this (decision #61).

## shopping

| Table | Key fields |
| --- | --- |
| `lists` | name, kind (`recurring` / `quick`), is main, default category (finance category id), sort order, archived at |
| `regular_items` | list, name, group, default quantity, is not-must, sort order |
| `trips` | list, started at, finished at, finished by, store (finance store id), category, must amount, not-must amount, the expenses it created, going by + going since |
| `trip_items` | trip, name, group, quantity, note, added by, is not-must, checked by + checked at, regular item (nullable), carried over (bool) |

A list's unfinished trip is its current list. A recurring list has exactly one; a quick list has a single trip. Finishing a trip calls `finance.createShoppingExpenses()` in the same transaction, then starts the next trip from the regular items plus the carried-over items.

## documents

| Table | Key fields |
| --- | --- |
| `documents` | name, type (`insurance` / `warranty` / `car_test` / `licence` / `passport` / `id_card` / `other`), member or car label (at most one), expires on, lead days (1–180, default 30), notes, file path + original name + size (always null for ID types), recurring expense (nullable, plain id), renewal task + the expiry date it was made for (plain id and date) |
| `renewal_snoozes` | member (own-member policy), document, renewal task (plain id), remind at, sent at |

Where a renewal stands (later, open, waiting for a new date, cancelled) is worked out from the document and its task's state on every read, never stored (decision #93). Exact rules: [spec 010 data-model.md](../../specs/010-documents-renewals/data-model.md).

## notifications

| Table | Key fields |
| --- | --- |
| `push_subscriptions` | member, endpoint (known push services only), keys, device label, last used at, failed at |
| `preferences` | member, notification type, enabled |
| `quiet_hours` | member, start day and time, end day and time (days empty = every day) |
| `queue` | member, type, actor, subject, values for the text (written in the member's language when shown), link, buttons, dedupe key, created at, deliver after, claimed until, sent at, withdrawn at, read at |
| `deliveries` | member, queue row, device, sent at, attempts, next attempt at, last error |

`queue` is both the outgoing queue and the in-app notification list. Every notifications table is readable and changeable only by its own member, and so are its rows in the audit log. Exact rules: [spec 008 data-model.md](../../specs/008-notifications-today/data-model.md).

## google

| Table | Key fields |
| --- | --- |
| `drive_connections` | member, Google account's email, connected at, ended at and why (`disconnected` / `left` / `removed` / `access_lost`) |
| `drive_tokens` | connection, the encrypted refresh token (null once ended), cleared at. No grants to the signed-in role; audited as `[secret]` (decision #98) |
| `spreadsheets` | member, connection, Google file id, language, keep up to date, last refreshed at, last result, failed nights, stopped at |
| `export_runs` | member, spreadsheet, export or refresh, started and finished at, result, months written, a short error code |
| `calendar_connections` | member, Google account's email, Google calendar id, syncs from, last synced at, failing since, ended at and why, the calendar's removal |
| `calendar_tokens` | connection, the encrypted refresh token; the same rules as `drive_tokens` |
| `calendar_entries` | member, connection, the task or event, Google's entry id, a hash of what was sent |

Every google table is readable only by its own member. Exact rules: [spec 011 data-model.md](../../specs/011-sheets-export/data-model.md), [spec 013 data-model.md](../../specs/013-calendar-sync/data-model.md).

## assistant

| Table | Key fields |
| --- | --- |
| `house_settings` | whether the assistant is on (one row per house; none means off) |
| `telegram_links` | member, Telegram's number and name for the account, linked at, ended at and why |
| `connect_links` | member, the code's hash, expires at, used at |
| `messages` | member, Telegram's chat and message numbers (together unique), state, outcome, notes as codes, whether the AI read it, the answer's number, undone at. Never the text |
| `message_results` | message, kind, the record's id, its last-changed time when saved, an item's earlier quantity, the order |
| `open_questions` | member, message, what it asks for, `waiting` (null once closed), expires at, closed at |

A member reads only their own rows, apart from the house's setting. `waiting` is the only place words from a message are kept; it's left out of the audit log and the backup. Exact rules: [spec 016 data-model.md](../../specs/016-telegram-assistant/data-model.md).

## platform

| Table | Key fields |
| --- | --- |
| `audit_log` | house, table name, row id, action (`insert` / `update` / `soft_delete` / `restore`), changed fields (before / after as JSON), actor member, at |
| `release_switches` | feature, enabled in production (global, not per house); signed-out visitors read only `look` |
| `job_runs` | job, last started, last finished, last status (global) |
| `sign_in_failures` | hashed email, failed at: Homi's limit on failed password sign-ins (global; decision #44) |

Every household table is set up by calling `platform.enable_household_table(table)` in its migration (RLS, policies, no hard delete, audit triggers); a database test fails if any household table misses these. Details: [specs/001-foundation/data-model.md](../../specs/001-foundation/data-model.md).

## Cross-schema references

Allowed foreign keys across schemas: to `identity.houses` and `identity.members` only. Other cross-module ids (for example `shopping.lists.category_id`, `finance.expenses.source_id`) are stored as plain uuids and validated by the owning module's public functions, so modules stay independent.
