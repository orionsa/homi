# Data model

The tables behind Homi, one Postgres schema per module. This is the design-level model: exact columns, types and indexes are fixed in each feature's plan and its migrations. Product behaviour behind each table is in `docs/product/`.

## Change log

- 2026-11-30: First version.
- 2026-12-04: platform: `sign_in_failures` (Homi's own sign-in limit, decision #44).
- 2026-12-04: finance: `tags`, `expense_tags` and `refunds` (product: tags on expenses and refunds linked to an expense).
- 2026-12-07: identity for spec 002: house emoji and cover photo; member birth date, who removed them and why; `invites` stores only the token's hash; new `setup_steps`; `platform.house_creators` (the allowlist). Exact rules: [spec 002 data-model.md](../../specs/002-houses-and-members/data-model.md).
- 2026-12-07: `identity.accept_invite` gives a joiner who chose no colour the lowest one no active member of the house uses (migration 0011, spec 002 T012).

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
| `houses` | name, emoji, cover photo path, accent colour, time zone (default `Asia/Jerusalem`), digest day and time |
| `members` | house, `user_id` (Supabase auth user; null for kids), display name, photo path, colour, role (`admin` / `adult` / `kid`), birth date (kids only), language (`he` / `en`), theme preference, removed at, removed by, removed reason (`removed` / `left` / `house_deleted`) |
| `invites` | house, token hash (SHA-256; the token itself is never stored), created by, expires at (7 days), cancelled at and by, used at and by |
| `setup_steps` | house, step (`you` / `members`; later specs add theirs), member (for personal steps), finished at |

Rules: a login user belongs to at most one non-removed member (one house per user in phase 1). A house always has at least one admin, checked by the database under a lock on the house (`keep_an_admin`). Who may change which member is a database trigger (`check_member_change`). Creating a house, joining one and restoring one go through database functions, because the person isn't a member yet (spec 002, research R2).

`platform.house_creators` (not a household table): the email addresses allowed to create a house, edited by the product owner in the Supabase dashboard ([house-creators runbook](../runbooks/house-creators.md)).

## tasks

| Table | Key fields |
| --- | --- |
| `task_series` | repeat rule (frequency, interval, weekdays, month day or nth weekday, ends: never / until date / count), template fields (title, type, description, location, time, reminder), default assignee, rotation (ordered member list, nullable), starts on, ended on |
| `tasks` | type (`appointment` / `todo`), title, description, location, starts at + ends at (appointment) or due date (to-do), assignee (nullable), assigned by, status (`open` / `waiting` / `accepted` / `done` / `cancelled`), decline reason, reminder offset (nullable = off), series + occurrence date (nullable), event (nullable), source (`manual` / `renewal`) + source id, done at, done by |
| `task_for_whom` | task, member |
| `series_acceptances` | series, member, accepted at |
| `task_comments` | task, author member, body |
| `task_files` | task, storage path, kind (photo / file), size, uploaded by |
| `events` | title, location, all day, starts at + ends at (timed) or start date + end date (all day / multi-day), note, reminder offset |
| `event_participants` | event, member (nullable), guest name (nullable); exactly one of the two |
| `event_files` | event, storage path, kind, size, uploaded by |

How repeating tasks work:

- A daily job creates each occurrence as a real `tasks` row about 60 days ahead.
- "Just this one" edits that single row.
- "From now on" ends the old series on that date and starts a new series.
- Rotation: each new occurrence's assignee is the next member in the rotation order. If that member has a `series_acceptances` row, the occurrence starts as `accepted`; otherwise `waiting`.

## finance

| Table | Key fields |
| --- | --- |
| `categories` | name (he), name (en), icon, colour, sort order, hidden. Seeded per house from the default list |
| `stores` | name |
| `expenses` | amount, category, is must, paid on (date), paid by, payment method, description, store (nullable), source (`manual` / `shopping` / `task` / `recurring`) + source id, recurring period (nullable) |
| `expense_months` | expense, month (first day), amount, is estimate |
| `expense_for_whom` | expense, member (saved in phase 1, shown in phase 2) |
| `recurring_expenses` | name, frequency (`monthly` / `bimonthly` / `yearly`), counting mode (`paid_month` / `spread`), fixed amount (bool), starts on, ends on (nullable) |
| `recurring_expense_versions` | recurring expense, effective from, amount, category, is must, payer, payment method |
| `recurring_periods` | recurring expense, period start month, period end month, expected amount, is estimate, status (`expected` / `confirmed`), expense (nullable, set when confirmed) |
| `incomes` | member (nullable = household), name, starts on, ends on |
| `income_versions` | income, effective from, monthly amount |
| `income_entries` | member (nullable), month, amount, description, source (`recurring` / `one_off`), income (nullable) |
| `tags` | name (unique in the house, ignoring case), archived at (nullable) |
| `expense_tags` | expense, tag |
| `refunds` | expense, amount, received on (date), description |
| `budgets` | category, monthly amount, effective from |
| `budget_alerts_sent` | budget, month, threshold (80 / 100) |

**`expense_months` is the heart of finance.** Every expense has one row per month it counts in:

- Counted in the month paid: one row.
- Electricity of ₪900 covering January–February: two rows of ₪450.
- Amounts that don't split evenly put the remainder agora in the first month, so rows always sum to the expense.

**Refunds count in their expense's months, not the month they arrive.** A refund lowers the expense's month rows: all of it in the one month for an expense counted when paid, and in proportion for an expense spread over several months (the exact rounding is fixed in the finance plan). The refunds of an expense never add up to more than the expense. A refund has no category or tags of its own: it uses its expense's, so they can't disagree.

The monthly dashboard sums `expense_months` plus estimate rows of `recurring_periods` that are not yet confirmed. Confirming a period creates the real expense and its month rows, and the estimate drops out.

## shopping

| Table | Key fields |
| --- | --- |
| `lists` | name, kind (`recurring` / `quick`), is main, default category (finance category id), sort order, archived at |
| `regular_items` | list, name, group, default quantity, is not-must, sort order |
| `cycles` | list, status (`active` / `archived`), started at, finished at, finished by, store (finance store id), must amount, not-must amount |
| `cycle_items` | cycle, name, group, quantity, note, added by, checked, checked by, checked at, regular item (nullable), carried over (bool) |

A recurring list has exactly one active cycle. A quick list has a single cycle. Finishing a cycle calls `finance.createShoppingExpenses()` in the same transaction, then starts the next cycle from the regular items plus the carried-over items.

## documents

| Table | Key fields |
| --- | --- |
| `documents` | name, type (`insurance` / `warranty` / `car_test` / `licence` / `passport` / `id_card` / `other`), member (nullable), car label (nullable), expires on, file path (always null for ID types), notes, recurring expense (nullable), lead days (default 30), current renewal task (nullable) |

## notifications

| Table | Key fields |
| --- | --- |
| `push_subscriptions` | member, endpoint, keys, device label, last used at, failed at |
| `preferences` | member, notification type, enabled |
| `quiet_hours` | member, start time, end time, days of week |
| `queue` | member, type, title and body (in the member's language), link, payload, created at, deliver after, sent at, attempts, last error, read at |

`queue` is both the outgoing queue and the in-app notification list.

## platform

| Table | Key fields |
| --- | --- |
| `audit_log` | house, table name, row id, action (`insert` / `update` / `soft_delete` / `restore`), changed fields (before / after as JSON), actor member, at |
| `release_switches` | feature, enabled in production (global, not per house) |
| `job_runs` | job, last started, last finished, last status (global) |
| `sign_in_failures` | hashed email, failed at: Homi's limit on failed password sign-ins (global; decision #44) |

Every household table is set up by calling `platform.enable_household_table(table)` in its migration (RLS, policies, no hard delete, audit triggers); a database test fails if any household table misses these. Details: [specs/001-foundation/data-model.md](../../specs/001-foundation/data-model.md).

## Cross-schema references

Allowed foreign keys across schemas: to `identity.houses` and `identity.members` only. Other cross-module ids (for example `shopping.lists.default_category`, `finance.expenses.source_id`) are stored as plain uuids and validated by the owning module's public functions, so modules stay independent.
