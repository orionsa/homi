# Data model: Finance dashboard and monthly budgets

## Schemas and migrations

Two new tables in the `finance` schema and one new notification type. The dashboard itself stores nothing: it's worked out from spec 003's rows (research R5).

Each new table is set up with `platform.enable_household_table` (spec 001). That gives it:
- `id`, `house_id`, `created_at/by`, `updated_at/by`, `deleted_at/by`;
- row-level security for the house's active members;
- the audit trigger;
- no hard delete.

As with all of finance, members of a house are its adults: kids have no login in phase 1 (houses-and-members.md), so the house rule is the adults rule (AC-8.1).

References inside the house are composite keys on `(house_id, id)` (decision #61).

Migrations, each landing with the task that first needs it (the next free numbers on `main` are 0031 and up):
- **0031_budgets.sql:** `finance.budgets`, `finance.budget_alerts_sent`, their indexes and rules, and the `dashboard` release switch (off).
- **0032_budget_alert_type.sql:** `budget_alert` added to `notifications.is_type`. It's in its own file because that function belongs to the notifications schema.

## finance.budgets

A category's monthly budget from a month on (research R1).

| Column | Type | Rule |
| --- | --- | --- |
| `category_id` | uuid | → `finance.categories` `(house_id, id)` |
| `starts_on` | date | first day of a month (`extract(day from starts_on) = 1`) |
| `amount` | bigint, null | agorot; `amount > 0` when set; **null = no budget from this month on** |

- **Unique:** `budgets_once` on `(house_id, category_id, starts_on) where deleted_at is null`.
- **Index:** the unique index above also serves "latest row on or before a month".
- **The budget for month M:** the row with the greatest `starts_on <= M`; none, or a null amount, means no budget.
- **Writes** come only from `setBudget` and `removeBudget`, which act on the house's current month (insert or update that month's row). Rows for earlier months are never changed.
- **Validation (Zod):** amount through finance's `amountSchema`, the same as an expense's (1 agora up to `MAX_AGOROT`).

## finance.budget_alerts_sent

That a category's 80% or 100% alert went out for a month (research R2).

| Column | Type | Rule |
| --- | --- | --- |
| `category_id` | uuid | → `finance.categories` `(house_id, id)` |
| `month` | date | first day of a month |
| `threshold` | smallint | `in (80, 100)` |

- **Unique:** `budget_alerts_sent_once` on `(house_id, category_id, month, threshold)`. `checkBudgetAlerts` inserts with `on conflict do nothing returning id`, so only one transaction ever claims a threshold.
- Rows are only added. No screen updates or deletes them.

## notifications.is_type

`budget_alert` is added to the list. The same list is in `NOTIFICATION_TYPES` and `SETTING_TYPES` (catalog.ts). `notifications.preferences.type` accepts it through the same function.

**Values** (`PARAMS_SCHEMAS.budget_alert`, research R4):

| Value | Type |
| --- | --- |
| `threshold` | `80` or `100` |
| `category` | `{ key: DefaultCategoryKey }` or `{ name: string }` (1–60 characters) |
| `percent` | integer ≥ 80, spending ÷ budget rounded down |
| `spent`, `budget` | agorot |

## Release switch

`platform.release_switches` gains `dashboard` (enabled in production: false). In code, `FEATURES` gains `"dashboard"`.

## Not stored

| Worked out | From |
| --- | --- |
| A month's totals, by category and must | `expense_months`, `income_entries`, bill periods (spec 003, `monthTotals`) |
| The 12-month trend, the comparison, a category's 12 months, the year | the same, for 12 or 13 months in one pass |
| A category's budget line | that category's `budgets` rows |
| Budget progress | `budgets` + the month's totals per category |
| Stores and trips | `expenses.store_id`, `source = 'shopping'`, `source_id`, and `expense_months` |
| Tag totals | `expense_tags`, `expense_months` |
| Upcoming large expenses | `recurring_expenses`, its versions and periods (bill-periods rule) |

## Erasure and removal

- **Budgets** belong to the house, not a person, so account erasure leaves them (privacy.md). Their audit entries name who changed them, and erasure anonymises that like every other house row.
- **A removed member** gets no more alerts: `enqueue` sends only to active adults.
