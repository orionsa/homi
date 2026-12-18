# Contract: finance module additions

What spec 009 adds to `src/modules/finance/index.ts`. Spec 003's contract ([../../003-money/contracts/finance-module.md](../../003-money/contracts/finance-module.md)) still holds. Every function takes the caller's transaction (`tx`) and finds the house from the signed-in member (`requireMember`), as before.

## Commands

### `setBudget(tx, input): Promise<void>`

- **Input** (`setBudgetSchema`): `{ categoryId: uuid, amount: amountSchema }`.
- **What it does:** gives the category this amount from the house's current month on (research R1). It inserts this month's row, or updates it if one exists. It then calls `checkBudgetAlerts(tx, [categoryId])`, so a budget set below spending already made alerts at once (AC-2.8).
- **Refuses:**
  - `not-found`: the category isn't in the house or is deleted;
  - `invalid`: the amount is 0 or out of range (Zod; the amount's own reason is shown, as on the expense form).

### `removeBudget(tx, input): Promise<{ previousAmount: number }>`

- **Input:** `{ categoryId: uuid }`.
- **What it does:** writes "no budget from this month on" (a null amount for this month) and answers the amount it had, for the undo toast. Undo calls `setBudget` with that amount.
- **Refuses:** `not-found`, and `no-budget` when the category has no budget this month.

### Changed commands

Each of these now ends with `checkBudgetAlerts(tx, <categories it touched>)`, inside its own transaction (research R3):
- `createExpense`, `updateExpense` (old and new category), `restoreExpense`, `deleteExpense`;
- `addRefund`, `updateRefund`, `deleteRefund`, `restoreRefund`;
- `confirmBillPeriod`;
- `createShoppingExpenses`;
- `deleteCategory` (the category its expenses move to).

Their inputs, results and refusals don't change. `budget-alert-callers.test.ts` checks that each one calls it.

## Internal (not exported)

### `checkBudgetAlerts(tx, categoryIds): Promise<void>`

In `budget-alerts.ts`. For the house's **current month** only:
1. reads the budgets of `categoryIds`;
2. adds up their real spending (no expected or estimated parts);
3. claims the reached thresholds in `budget_alerts_sent`;
4. calls `notifications.enqueue` once per category with the newest newly claimed threshold, sent to `identity.listAdults(house)`, with `actorMemberId: null`.

Does nothing in production while `dashboard` or `notifications` is off.

### `monthTotals(tx, house, months): Promise<Map<Month, MonthSummary | null>>`

Used by `getMonthSummary`, `getDashboard`, `getCategoryHistory` and `getYear`.

In `queries/monthTotals.ts`. Spec 003's month summary for one or more months, from three queries and one `loadBills` (research R5). `house` is the caller's `{ id, timeZone }` (the time zone gives "today" for unpaid bills). It answers `null` for a month before the house's first month with data. It's built on `monthSummaries` in the same file, which `getMonthSummary` also calls, so that function still answers a full summary for any month, as before.

## Queries

### `getDashboard(tx, month): Promise<Dashboard>`

- **Input:** `month` (`YYYY-MM`, `monthSchema`).
- **Answers:**

```ts
type Dashboard = {
  month: Month;
  isCurrentMonth: boolean;
  summary: MonthSummary;               // spec 003's, unchanged: tiles, categories, must / nice
  compare: "month" | "year";           // ?compare=, default "month"
  comparison: MonthComparison | null;  // null: the other month is before the house's first data
  trend: { month: Month; totals: { income: number; expenses: number; notYetReal: number; left: number } | null }[]; // 12, oldest first
  budgets: BudgetProgress;             // as getBudgetProgress
  stores: { storeId: string; name: string; spent: number; trips: number; averagePerTrip: number | null }[]; // largest first
  tags: { tagId: string; name: string; total: number }[];  // not archived, largest first
  upcoming: { billId: string; name: string; dueMonth: Month; amount: number; estimate: boolean }[]; // [] unless isCurrentMonth
  range: { first: Month | null; last: Month };  // for the month picker
};
```

All amounts are in agorot. `stores` reads `trips` and `averagePerTrip` from finance's own rows (research R7). `upcoming` lists the open periods of yearly and every-2-months bills due in the 3 months after the current one (R9).

```ts
type MonthComparison = {
  other: Month;
  expenses: { picked: number; other: number; change: number };
  estimatesIn: ("picked" | "other")[];
  categories: { categoryId: string; picked: number; other: number; change: number; percent: number | "new" }[];
};
```

The comparison comes from `compareMonths` (research R13), over the same `monthTotals` as the trend.

### `getCategoryHistory(tx, categoryId, month): Promise<CategoryHistory>`

```ts
type CategoryHistory = {
  categoryId: string;
  hidden: boolean;
  months: { month: Month; total: number | null; notYetReal: number; budget: number | null }[]; // 12, oldest first
  total: number;
  average: number | null;   // over months with data (research R14)
};
```

Refuses `not-found` for a category that isn't in the house or is deleted (AC-10.5).

### `getYear(tx, year): Promise<YearView>`

```ts
type YearView = {
  year: number;
  totals: { income: number; expenses: number; left: number; expected: number; estimated: number; must: number; niceToHave: number };
  months: { month: Month; totals: { income: number; expenses: number; notYetReal: number; left: number } | null }[]; // Jan–Dec
  categories: { categoryId: string; total: number; average: number | null }[]; // largest total first; null when no month so far has data
  range: { first: number | null; last: number };  // the years with data; the picker isn't limited to it (2000–2100)
};
```

Every total is the sum of its months' `monthTotals` (research R16, SC-009).

### `getBudgetProgress(tx, month): Promise<BudgetProgress>`

```ts
type BudgetProgress = {
  rows: {
    categoryId: string;
    budget: number;
    spent: number;        // the category's month total, as the dashboard's (real + expected + estimated)
    notYetReal: number;   // its expected or estimated part, drawn hatched
    percent: number;      // spent * 100 / budget, rounded down
    tone: "normal" | "warning" | "over"; // warning from 80%, over above 100%
    hidden: boolean;      // the category is hidden (AC-1.5)
  }[];                     // largest percent first, then the house's category order
  total: { spent: number; budget: number } | null; // null when the month has no budgets
};
```

Used by the dashboard (AC-4.1–4.6) and Today (AC-7.1).

### `listBudgets(tx): Promise<BudgetSetting[]>`

The settings screen's list: every category that isn't deleted, in order, with `hidden`, this month's `amount` (or null), and whether it has a row this month. Hidden categories without a budget are left out (AC-1.1, AC-1.5).

### `listTagTotals(tx): Promise<{ tagId; name; total }[]>`

Tags that aren't archived or deleted, each with what its expenses finally cost across all months (research R8). Also exported for the tags screen's later use.

### `compareMonths(picked, other): MonthComparison` (arithmetic, internal)

Pure; unit-tested (research R13).

## Errors

`FINANCE_ERROR_CODES` gains `no-budget`. Every code has he and en texts under `money.errors`.

## Notifications catalog (notifications module)

- `NOTIFICATION_TYPES` and `SETTING_TYPES` gain `budget_alert`.
- `FEATURE_OF.budget_alert = "dashboard"`, `ACTIONS_OF.budget_alert = []`.
- `PARAMS_SCHEMAS.budget_alert`: the values in [data-model.md](../data-model.md#notificationsis_type).
- `messages.ts` writes the three texts of research R4 in he and en. The category's name comes from its key (translated) or as typed.
