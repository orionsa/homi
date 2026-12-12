# Data model: Money

The new `finance` schema, plus small changes to `identity` and `platform`, on top of spec 001's and spec 002's data models ([001](../001-foundation/data-model.md), [002](../002-houses-and-members/data-model.md)). Every finance table is a household table set up with `platform.enable_household_table()`: house isolation, audit columns, soft delete, audit log and no hard delete. Exact SQL is written in the tasks; this file fixes the fields, rules and states. Reasons are in [research.md](research.md).

**Common to every table below** (not repeated): `id`, `house_id`, `created_at/by`, `updated_at/by`, `deleted_at/by`; a unique constraint on `(house_id, id)` so other finance rows can point to it with a composite key (R12).

**Money:** every amount is `bigint` agorot. "Typed amount" means `check (amount between 1 and 999999999)` (R1).

**Months:** a `date` on the first day of the month, `check (extract(day from x) = 1)` (R4).

## finance.categories

| Field | Type | Rule |
| --- | --- | --- |
| `default_key` | text, null | one of the 14 keys of the default list (`housing`, `bills`, `supermarket`, `food_out`, `car`, `health`, `kids_education`, `home_maintenance`, `clothes`, `leisure`, `subscriptions`, `gifts_events`, `loans`, `other`); unique per house among rows not deleted |
| `name` | text, null | 1–30 characters, normalised (R11); null means "the translated default name". `default_key` or `name` must be set |
| `emoji` | text | one emoji, at most 16 characters (as spec 002's house emoji) |
| `color` | smallint | 1–12 (member colours) |
| `sort_order` | integer | order in pickers and for ties in totals |
| `hidden` | boolean | default false; hidden categories aren't offered (AC-7.4) |

Unique per house: `lower(name)` among rows not deleted. A default category that is renamed keeps its `default_key`, so it is still recognised.

## finance.stores

| Field | Type | Rule |
| --- | --- | --- |
| `name` | text | 1–40 characters, normalised; unique per house ignoring case among rows not deleted |
| `hidden` | boolean | default false |

## finance.tags

| Field | Type | Rule |
| --- | --- | --- |
| `name` | text | 1–40 characters, normalised; unique per house ignoring case among rows not deleted |
| `archived_at` | timestamptz, null | archived tags aren't suggested (AC-6.6) |

A tag on an expense that isn't deleted can't be deleted (module check, AC-6.7).

## finance.expenses

| Field | Type | Rule |
| --- | --- | --- |
| `amount` | bigint | typed amount |
| `category_id` | uuid | → categories `(house_id, id)` |
| `is_must` | boolean | default true |
| `paid_on` | date | the expense's date in the house's calendar |
| `paid_by` | uuid | → identity.members `(house_id, id)`; active adult or admin when chosen (module) |
| `payment_method` | text, null | `credit_card`, `cash`, `bank_transfer`, `other` |
| `description` | text, null | at most 200 characters |
| `store_id` | uuid, null | → stores `(house_id, id)` |
| `source` | text | `manual` (default), `recurring`, `shopping` (spec 005); `task` allowed now for a later spec (FR-004) |
| `source_id` | uuid, null | null exactly when `source = 'manual'`. For `recurring`: the `recurring_periods` row. For `shopping`: the trip (`shopping.trips`, spec 005). Plain uuid for other modules' sources (architecture: cross-module ids) |
| `covers_from` | date (month), null | for an expense spread over months: the first month it covers |
| `covers_months` | smallint, null | 1–12; set together with `covers_from` |

**Which months an expense counts in:** `covers_from` and the `covers_months − 1` months after it, when set; otherwise the month of `paid_on`.

## finance.expense_months

The heart of finance (R2, R3). One row per month an expense counts in.

| Field | Type | Rule |
| --- | --- | --- |
| `expense_id` | uuid | → expenses `(house_id, id)` |
| `month` | date (month) | unique per expense among rows not deleted |
| `amount` | bigint | `≥ 0` (one agora over two months gives 1 and 0) |
| `refunded` | bigint | `0 ≤ refunded ≤ amount`; this month's share of the expense's refunds (R3) |

Rows are written only by the finance module, from `splitOverMonths` and the refund rule. Rows for months the expense no longer covers are soft-deleted (no hard delete).

**Checked at commit** by the deferred constraint trigger `finance.check_expense_months` (R3), for every expense touched in the transaction that isn't deleted:
- its rows that aren't deleted add up to `expenses.amount`;
- their `refunded` values add up to the sum of its refunds that aren't deleted;
- that sum is at most `expenses.amount`.

## finance.expense_for_whom

| Field | Type | Rule |
| --- | --- | --- |
| `expense_id` | uuid | → expenses `(house_id, id)` |
| `member_id` | uuid | → identity.members `(house_id, id)`; any member, kids included |

Unique `(expense_id, member_id)` among rows not deleted. Never used in a total in phase 1 (FR-005).

## finance.expense_tags

| Field | Type | Rule |
| --- | --- | --- |
| `expense_id` | uuid | → expenses `(house_id, id)` |
| `tag_id` | uuid | → tags `(house_id, id)` |

Unique `(expense_id, tag_id)` among rows not deleted. Removing a tag from an expense soft-deletes the row.

## finance.refunds

| Field | Type | Rule |
| --- | --- | --- |
| `expense_id` | uuid | → expenses `(house_id, id)` |
| `amount` | bigint | typed amount |
| `received_on` | date | shown, never counted by itself (R3) |
| `description` | text, null | at most 200 characters |

No category, must or tags of its own: it uses its expense's (FR-018). A refund of a deleted expense doesn't count anywhere (R10).

## finance.recurring_expenses (bills)

| Field | Type | Rule |
| --- | --- | --- |
| `name` | text | 1–60 characters |
| `frequency` | text | `monthly`, `bimonthly`, `yearly` (1, 2 or 12 months) |
| `counting` | text | `paid_month`, `spread` |
| `spread_side` | text, null | `before`, `from_payment`; set exactly when `counting = 'spread'` (AC-3.1) |
| `is_fixed` | boolean | fixed amount (expected) or variable (estimate) |
| `first_due_on` | date | the first payment date; its day is every payment's day (AC-3.2) |
| `ends_on` | date, null | `≥ first_due_on`; no period due after it (AC-3.9) |
| `resumes_on` | date (month), null | set when restored: no period due before it (AC-3.10) |

## finance.recurring_expense_versions

| Field | Type | Rule |
| --- | --- | --- |
| `recurring_expense_id` | uuid | → recurring_expenses `(house_id, id)` |
| `effective_from` | date (month) | a due month of the bill; unique per bill among rows not deleted. The first version starts at the first due month |
| `amount` | bigint | typed amount, **per payment** (R7) |
| `category_id` | uuid | → categories `(house_id, id)` |
| `is_must` | boolean | |
| `payer_id` | uuid | → identity.members `(house_id, id)` |
| `payment_method` | text, null | as on expenses |

A period uses the latest version whose `effective_from` is on or before its due month (R7).

## finance.recurring_periods

Only periods that differ from their bill have a row (R5).

| Field | Type | Rule |
| --- | --- | --- |
| `recurring_expense_id` | uuid | → recurring_expenses `(house_id, id)` |
| `due_month` | date (month) | a due month of the bill; **unique per bill, deleted rows included** |
| `status` | text | `expected` (changed "just this one", not paid) or `confirmed` |
| `expense_id` | uuid, null | → expenses `(house_id, id)`; set exactly when `confirmed`; unique |
| `amount` | bigint, null | "just this one" amount; null means the bill's |
| `category_id` | uuid, null | "just this one" category |
| `is_must` | boolean, null | "just this one" |
| `payer_id` | uuid, null | "just this one" payer |
| `payment_method` | text, null | "just this one": a method, or `none` for "no method this time"; null means the bill's |

**Skipped** (an adult deleted one period, edge case) = the row is soft-deleted; restoring it brings the period back.

**States of a period**

```text
  worked out from the bill (no row)
        │  month it covers begins → counts as "expected" (fixed) or "estimate" (variable)
        │  due date comes          → also "waiting" on the card
        │
        ├── "just this one" change ──► row, status expected (still counts, still waits)
        ├── delete this period ──────► row soft-deleted = skipped (counts nowhere; restorable)
        └── Paid / Enter amount ─────► row, status confirmed + expense (real amounts only)
                                          │ expense deleted → back to waiting (R10)
                                          │ expense restored → confirmed again,
                                          │   unless paid again meanwhile (refused)
```

## finance.incomes (recurring income)

| Field | Type | Rule |
| --- | --- | --- |
| `name` | text | 1–60 characters |
| `member_id` | uuid, null | → identity.members `(house_id, id)`; null = household (AC-4.1) |
| `starts_month` | date (month) | |
| `ends_month` | date (month), null | `≥ starts_month`; set by an adult, or by a removal (R9) |
| `resumes_month` | date (month), null | set when restored (AC-4.6) |

## finance.income_versions

| Field | Type | Rule |
| --- | --- | --- |
| `income_id` | uuid | → incomes `(house_id, id)` |
| `effective_month` | date (month) | unique per income among rows not deleted; the first is `starts_month` |
| `amount` | bigint | typed amount, per month |

## finance.income_entries

| Field | Type | Rule |
| --- | --- | --- |
| `source` | text | `recurring` or `one_off` |
| `income_id` | uuid, null | → incomes `(house_id, id)`; set exactly when `recurring` |
| `member_id` | uuid, null | → identity.members `(house_id, id)`; null = household. Copied from the income for recurring entries |
| `month` | date (month) | the month it counts in |
| `received_on` | date | one-off: its date; recurring: the month's first day. `month` is the month of `received_on` |
| `amount` | bigint | typed amount |
| `description` | text, null | at most 200 characters |

**Unique `(income_id, month)` for recurring entries, deleted rows included**, so the job never adds a month twice or brings back a deleted one (R8, SC-004).

## Changes outside finance

| Where | Change |
| --- | --- |
| `identity.members` | unique constraint on `(house_id, id)`, for the composite keys (R12) |
| `identity.setup_steps.step` | `check` gains `money` (house-wide, admins), like `members` (R13) |
| `platform.release_switches` | row `finance`, off (FR-029) |
| `cron` | `finance-income` every hour at minute 5, through `platform.call_job` (R8) |

## Functions

| Function | Who may call | What it does |
| --- | --- | --- |
| `finance.add_default_categories(house)` | `authenticated` (a member of that house, under row-level security), `service_role` | inserts the 14 default categories in order, unless the house already has categories (R11). Used by the migration for existing houses, by the seed and by `setUpHouseMoney` |

Not `security definer`: it runs as the caller, so row-level security still applies.

## Triggers

| Trigger | On | Does |
| --- | --- | --- |
| `check_expense_months` | `expenses`, `expense_months`, `refunds`; deferred constraint trigger, after insert or update | at commit, the three checks under `expense_months` (R3) |

Plus spec 001's triggers on every table through `enable_household_table`.

## Indexes (for the screens' queries)

- `expense_months (house_id, month)` where not deleted: month totals.
- `expenses (house_id, paid_on desc)` where not deleted: the month's list.
- `income_entries (house_id, month)` where not deleted.
- `expense_tags (tag_id)` where not deleted: a tag's page.
- The unique indexes above.

## What earlier specs' tables and tests need

- The convention test picks up every finance table automatically. The isolation tests gain every finance table (R12).
- `npm run db:types` covers the `finance` schema; `src/lib/db/types.ts` is regenerated.
- Spec 002's `setupStepSchema` and `getSetupChecklist` add `money` (admins, house-wide). The app filters it out while `finance` isn't released (R13).
- The members screen's "Remove" and the profile's "Leave house" actions call `finance.endIncomeOf` first, in the same transaction (R9).
- The new-house action calls `finance.setUpHouseMoney` right after `createHouse`, in the same transaction (R11).
- The architecture [data-model.md](../../docs/architecture/data-model.md) finance section is updated by this plan's pull request.
