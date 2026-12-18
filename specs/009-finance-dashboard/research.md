# Research: Finance dashboard and monthly budgets

The decisions behind [plan.md](plan.md), checked against the code on `main` on 2026-12-18, after spec 008 and PRs #134 and #135. Earlier specs' decisions still hold. This file adds what budgets and the dashboard need.

Most of this spec reads money that spec 003 already stores, so the main risk is two screens disagreeing about the same month. Everything here reuses spec 003's month rows and bill periods, and the old month summary and the dashboard share one piece of code (R5). The rest are three new things:
- a small table of budgets (R1);
- a once-per-month record of alerts (R2, R3);
- charts drawn by Homi itself, without a library (R6).

The owner added four chart features after the spec was merged (User Stories 9–12, R13–R16). They all read `monthTotals` too, so every chart agrees with the dashboard.

## R1. Budgets: one row per category and starting month

- **Decision:** `finance.budgets` holds one row per category per month in which its budget started or changed: `category_id`, `starts_on` (the first day of a month), `amount` (agorot, more than 0, or **null for "no budget from this month on"**).
  - **The budget for month M** is the row with the latest `starts_on` on or before M that isn't deleted. If its amount is null, or there's no such row, the category has no budget that month.
  - **Setting, changing or removing** always acts on the **current month** in the house's time zone (AC-1.2–AC-1.4):
    - If the category already has a row for this month, that row's amount is updated.
    - Otherwise a row for this month is added.
    - Removing writes null. Earlier rows are never touched, so past months keep their budget (AC-4.6).
  - **One live row per category and month:** a unique index on `(house_id, category_id, starts_on)` where `deleted_at is null`.
  - **Undo after removing** (AC-1.4) sets the amount back to what it was. The toast carries the old amount and calls `setBudget` with it. That leaves the month exactly as before the removal: the budget applies from this month on, and earlier months were never touched.
  - **History:** every change is in the audit log (AC-8.3). `deleted_at` exists as on every household table, but the screens never use it. Removing a budget isn't deleting data, just a new state from this month on.
  - **A hidden category** keeps its budget (AC-1.5). **A deleted category** (spec 003 moves its expenses to another category) drops out: its budget rows stay but are ignored while the category is deleted, and come back if the category is restored.
- **Rationale:**
  - The data model already lists "category, monthly amount, effective from". The one change is a null amount, so removing from a month on needs no second table.
  - Reading a month's budget is one short query, and the table stays tiny: a few rows per category per year.
- **Alternatives:**
  - **A start and end month on each row:** two rows to update on every change, and ranges that can overlap.
  - **Soft-deleting the row to remove a budget:** the previous month's row would then apply again, which is wrong.
  - **One budget per category with no history:** past months would change when today's amount changes, against AC-1.3.

## R2. Alerts sent: one row per category, month and threshold

- **Decision:** `finance.budget_alerts_sent` has `category_id`, `month` (first day) and `threshold` (80 or 100), with a unique index on `(house_id, category_id, month, threshold)`.
  - **Keyed by the category, not the budget row:** the architecture's sketch said "budget, month, threshold". But a budget changed in the middle of a month updates the same row (R1), and "once per threshold per month" (AC-2.4) is about the category's month. The architecture's data model is updated in this PR.
  - Rows are only ever added. A refund that brings spending back under 80% doesn't remove the record (AC-2.4).
- **Rationale:** the unique index is what makes "never twice" hold, even when two changes save at the same moment (R3).
- **Alternatives:** `notifications.enqueue`'s once-only key alone. It works per person, so an adult who joins in the middle of a month would get an 80% alert that everyone else got weeks earlier. It also can't record "80% is done because we jumped straight to 100%" (AC-2.3).

## R3. When alerts are checked: after every change that can raise spending, in the same transaction

- **Decision:** one function, `checkBudgetAlerts(tx, categoryIds)` in `src/modules/finance/budget-alerts.ts`. It runs at the end of every finance command that changes what an expense, refund, bill payment or budget adds up to, inside that command's transaction. For each category given that has a budget this month, it:
  1. **Adds up real spending this month:** the month rows (amount minus refunded) of expenses that aren't deleted, in the house's current month. Expected bills and estimates are left out (AC-2.6).
  2. **Works out which thresholds are reached:** 80 when spending is at least 80% of the budget, 100 when at least 100%. The comparison uses whole agorot (`spent * 100 >= budget * 80`), so there's no rounding.
  3. **Claims each reached threshold** with `insert … on conflict do nothing returning`. Only a threshold this transaction claimed is new.
  4. **Sends at most one alert:** "100%" if 100 was newly claimed, otherwise "80%" if 80 was. When both are claimed at once, only the 100% alert goes out (AC-2.3), and 80 is still recorded, so it never comes later that month.
  5. **Sends to every adult of the house**, with `actorMemberId: null`, so the person who caused it gets it too (AC-2.5). Spec 008's enqueue still leaves out anyone who isn't an active adult.
- **Which commands call it:**
  - `createExpense`, `updateExpense` (the old and new category), `restoreExpense`;
  - `addRefund`, `updateRefund`, `deleteRefund`, `restoreRefund`;
  - `confirmBillPeriod`;
  - `createShoppingExpenses`;
  - `deleteCategory` (with the category its expenses move to);
  - `setBudget`, which is how a budget raised or added mid-month alerts at once (AC-2.8).
  
  Commands that only lower spending (deleting an expense, adding a refund) call it too. It costs one small query and leaves nothing to forget. A unit test lists finance's exported commands and fails if one that writes month rows, refunds or budgets doesn't call it, like spec 007's removal-callers check.
- **Only the current month** (AC-2.7): the house's current month is worked out in the function. A change dated in another month adds up nothing for it.
- **Switches:** in production, nothing is checked or recorded while `dashboard` or `notifications` is off (spec edge case "notifications off but dashboard on"). Locally and on previews both are on.
- **State, not before-and-after:** the function looks only at where spending is now and what was already sent, not at what this one change added.
  - That gives AC-2.1, AC-2.2 and AC-2.8 the same rule.
  - A rolled-back change records and sends nothing, because the claim is in its transaction (FR-015).
  - **One difference from the spec's edge case** (flagged for the owner): a future-dated expense that already puts next month past 80% alerts at the first saved change in that category once that month has begun, even if that change is small. The spec says "only if a later change crosses a threshold". Recording what each change added would cost a second sum for every change.
- **Rationale:**
  - It's the same pattern spec 008 uses (enqueue inside the change), so an alert exists if and only if the change saved.
  - No scheduled job is needed: nothing happens on the 1st (spec edge case), since expected bills never alert.
- **Alternatives:**
  - **A database trigger on `expense_months`:** finance rules hidden in SQL, and it would have to call notifications' functions from the database.
  - **An hourly job:** up to an hour late, against SC-004's 1 minute.
  - **Comparing before and after for each change:** twice the work in every money command, for the one future-dated case above.

## R4. The `budget_alert` notification type

- **Decision:** one new type, `budget_alert`, in spec 008's catalog. Its values:
  - `threshold` (80 or 100);
  - the category as `{ key }` for a default category or `{ name }` for the house's own, so the text names it in the reader's language (spec assumption);
  - `percent`, `spent` and `budget` in agorot.
- **Texts:**
  - 80: "Food out is at 82% of its ₪800 budget".
  - 100, when spending equals the budget: "Food out has reached its ₪800 budget".
  - 100, when spending is above it: "Food out is over budget: ₪810 of ₪800".
  - `percent` is rounded down, so the text never says 80% before it's reached.
- **Link:** `/money?month=YYYY-MM`, the dashboard on that month. No buttons, and no subject, since there's nothing to withdraw.
- **Switches and settings:**
  - Its feature in the catalog is `dashboard`, so "Budget alerts" shows in personal settings only while the dashboard is released (AC-2.9). The dashboard itself needs `finance`.
  - It follows spec 008's preferences and quiet hours like any other type.
- **Database:** migration 0032 adds `budget_alert` to `notifications.is_type`. It's in its own file because that function belongs to the notifications schema.
- **Privacy:** the phone text holds only the category's name, the percentage and the amounts (AC-8.4).
- **Rationale:** one personal setting means one type. The threshold is a value, as the reminder types carry their times.
- **Alternatives:** two types, `budget_80` and `budget_100` (two settings for one thing in personal settings).

## R5. The dashboard's numbers: one place shared with the month summary

- **Decision:** spec 003's `getMonthSummary` is split. A new internal function, `monthTotals(tx, houseId, months)`, does the work for one month or for twelve, from:
  - the month rows: one `group by month, category, is_must` query over `expense_months` for all the months asked;
  - the income entries: one query, grouped by month;
  - the bill periods: `loadBills` once, then `billPartsIn` per month in memory;
  - `summarizeMonth` for each month.

  `getMonthSummary` becomes `monthTotals` for one month. A new `getDashboard(tx, month)` asks for the 13 months ending at the picked month (the trend's 12, and the same month last year for the comparison, R13), and in the same transaction for:
  - budgets with their progress (R1);
  - stores (R7) and tags (R8);
  - upcoming large expenses (R9), for the current month only (AC-6.3).
- **The trend's empty months** (AC-3.5): months before the house's first month with any expense row or income entry come back as "no data", not zeros.
- **The month picker** (spec assumption): back to the house's first month with data, forward to the last month that has an expected bill part or a future-dated expense row. Spec 003's `MonthSwitcher` is reused.
- **Speed (SC-002):**
  - `expense_months_totals` and `income_entries_totals` (migration 0012) already index by house and month.
  - Bills are worked out in memory: a few dozen bills × 12 months.
  - The dashboard is one transaction of about 8 short queries. That's within spec 006's 1-second target for 3 years of data. Spec 006's speed measurement (`npm run measure:speed`) gets a dashboard page.
- **Rationale:** the dashboard and the expense list read the same month rows through the same code, so they can't disagree (SC-003). Spec 003's month-summary tests move to `monthTotals` and the dashboard.
- **Alternatives:**
  - A stored monthly totals table (a second copy that can go stale; refunds and bill confirmations would all have to update it);
  - a database view (bill periods are worked out in code, decision #58, so a view can't include them).

## R6. Charts: our own SVG components in `@/ui`, no library

- **Decision:** six new components in `src/ui`, each only drawing what it's given:
  - **`ProgressBar`**: `value`, `max`, `estimate` (the hatched part), `tone` (`normal` / `warning` / `over`). Already planned in ui-components.md for budgets.
  - **`PieChart`**: slices with an amount, a colour (the category's colour from spec 003's palette) and a hatched part. The slices are drawn as SVG arcs.
  - **`ShareBar`**: one bar split in two, for must vs. nice-to-have.
  - **`TrendChart`**: 12 groups of two columns (income, expenses, the expenses' estimated part hatched on top), and what's left as a marker with its amount. Months follow the reading direction: in Hebrew the oldest month is on the right. It also draws a **single series** (one category's months, R14; a tag's months, R15), with an optional **reference line** that can step from month to month (the budget that applied).
  - **`ComparisonBars`**: one row per category with a bar going up or down from a zero line, and the change in shekels and percent beside it (R13).
  - **`ChartTable`**: a visually hidden table under each chart with the same numbers, for screen readers and anyone who can't tell the colours apart (AC-3.9).
- **How they're drawn:**
  - **Hatching** is one SVG `<pattern>` of diagonal lines in the slice's own colour, and the same pattern as a CSS background for the progress bar, so "estimated" looks the same everywhere (AC-3.6).
  - **Each chart's legend** is a list of rows under it, each with its name, amount and share. **The rows are the tap targets** (a category's row opens the filtered list, AC-3.3), because a thin slice is too small to tap on a phone.
  - **Colours** come from the design tokens. The warning and over-budget tones also carry words ("Over budget"), never colour alone (AC-4.3).
- **Rationale:**
  - A pie, a split bar, a progress bar, up-and-down bars and grouped columns are about 400 lines of plain SVG in all.
  - A library would bring its own styles, left-to-right assumptions and a dependency to keep updated (constitution V, VI). Decision #77 chose the same for the calendar.
  - No new dependency means no decision is needed for FR-014, but one is recorded anyway (decision #90) so the next chart doesn't reopen the question.
- **Alternatives:**
  - **Recharts:** about 100 KB on the money screen, built on D3, and right-to-left is up to us anyway.
  - **Chart.js:** draws on a canvas, so there's no text for screen readers.
  - **A paid chart service:** constitution V.

## R7. Stores: worked out from finance's own rows

- **Decision:** for the picked month, per store:
  - **spending** = the month rows (amount minus refunded) of expenses with that store that aren't deleted, largest first (AC-5.1);
  - **trips** = how many different shopping trips have an expense in that month with that store (expenses with `source = 'shopping'`, counted by `source_id`). A trip's expenses carry its store and date (spec 005), so a trip counts in the month it finished;
  - **average per trip** = those trip expenses' total ÷ trips, in whole agorot rounded to the nearest. Expenses with a store that didn't come from a trip count in the store's spending but not in its average (AC-5.2);
  - with no trips, only the spending shows.
- **Rationale:**
  - Finance never reads shopping's tables (constitution II), and it doesn't need to: the trip's expenses already say which trip they came from (decision #69).
  - A trip that cost ₪0 made no expense, so it doesn't count. That matches "average spend".
- **Alternatives:** asking shopping for its finished trips through its index. That's a second module call for a number finance already has, and a deleted trip expense would still count as a trip.

## R8. Tags: totals across all months

- **Decision:** a new query, `listTagTotals(tx)`. For every tag that isn't archived or deleted, it sums the month rows (amount minus refunded) of its expenses that aren't deleted, over all months. It's the same sum as spec 003's `getTagSummary`, in one grouped query, sorted largest first and linking to `/money/tags/<id>`.
  - Tags with a total of ₪0 are shown, since they're still the house's tags.
  - Tag totals are never added together (AC-5.3).
- **Rationale:** a tag is a trip or a project across months (finance.md, "Tags"). Its all-time total is the number people ask for.
- **Alternatives:** only the picked month's tagged spending (most tags would show a fraction, or nothing).

## R9. Upcoming large expenses: bill periods in the next 3 months

- **Decision:** from `loadBills` and `periodsOf(bill, current + 3 months, today)` (spec 003), keep each payment where:
  - the bill is yearly or every-2-months;
  - its due month is one of the 3 months after the current one;
  - it isn't confirmed or skipped (`status = 'open'`).

  Each one shows the bill's name, the payment's amount ("about" when the period is an estimate) and its due month, soonest first, then by name (AC-6.1). Bills that have ended give no periods after their end (AC-6.2). Each opens `/money/bills/<id>` (AC-6.4). The list shows only when the picked month is the current month (AC-6.3).
- **Rationale:** the bill-periods rule already knows due months, skips, ends and estimates. Nothing is stored.
- **Alternatives:** "large" as an amount threshold (the owner chose frequency, 2026-12-18).

## R10. Today's budget section

- **Decision:** Today calls `finance.getBudgetProgress(tx, currentMonth)`, the same function the dashboard's Budgets part uses. It shows:
  - the month's spending in budgeted categories against the sum of their budgets;
  - each category at 80% or more of its budget, largest percentage first.

  Each line opens `/money`. Spending here is the progress bar's (real plus expected and estimated), the same as the dashboard's bars (AC-4.2), so Today and the dashboard agree. The section comes right after the bills sections, in the second column from 1024 px (AC-7.3). It's hidden when the month has no budgets (AC-7.2), or when `finance` or `dashboard` isn't released.
- **Rationale:** one function for both screens means one set of tests.

## R11. The `dashboard` release switch, and the old month summary

- **Decision:**
  - **The switch:** migration 0031 adds the `dashboard` row (off), and `FEATURES` gains `dashboard`. While it's off in production:
    - `/money` shows spec 003's month summary exactly as today;
    - `/money/settings/budgets` is "page not found" and the settings list has no Budgets row;
    - `checkBudgetAlerts` does nothing (R3);
    - "Budget alerts" isn't in personal settings (R4);
    - Today has no budget section;
    - there's no comparison, no category page, no year view, and tag pages keep spec 003's lists without charts (R13–R16).
  - **The old summary** stays in the code behind the switch until the release. Its removal is the release task's last step, after the owner turns `dashboard` on, so production never shows a gap.
- **Rationale:** `main` must be releasable after every merge (constitution VIII). Swapping the summary out without a switch would show a half-built dashboard in production.
- **Alternatives:** removing the summary at the first dashboard task (production would change before you approved it).

## R12. Seed data and tests

- **Seed:** `scripts/seed-budgets.ts`, run by `npm run seed` after the money seed. House A gets:
  - **budgets:** Supermarket past 80% this month, Food out over 100%, Bills with an estimate in it, and Food out changed from ₪800 to ₪1,000 three months ago;
  - **bills:** one yearly and one every-2-months bill, due in the next 3 months;
  - **history:** expenses and income for the 14 months before today, so the trend has a first month with data inside its window;
  - **stores and tags:** two stores with trips, and one archived and two active tags.

  House B stays empty.
- **Tests, named `009 AC-x.y …`:**
  - **unit:** budget-for-a-month, threshold claims, the percent text, pie and progress arithmetic, the trend's empty months, upcoming periods;
  - **integration:** `checkBudgetAlerts` with every caller, two changes at once, both switches off, past and future months; `getDashboard` against hand-worked figures for months with refunds, spread bills and estimates (SC-003);
  - **pgTAP:** the two tables' rules;
  - **isolation:** both tables in `tests/integration/isolation.test.ts`;
  - **end-to-end:** the dashboard, budgets settings and Today, at phone size in he and en and on desktop;
  - **release gate:** a production-mode test for the `dashboard` switch.

## R13. Comparing months (User Story 9)

- **Decision:** a pure function, `compareMonths(picked, other)`, in `arithmetic/compareMonths.ts`, takes two `MonthSummary` values and answers:
  - the expenses of both and their change;
  - per category, both totals and the change in agorot and percent (rounded to a whole percent, away from zero, so a real change never shows as 0%), `"new"` when the other month had nothing;
  - categories with spending in either month, largest change in shekels first (up or down), ties in the house's order.

  `getDashboard` asks `monthTotals` for 13 months (the picked month and the 12 before it), so last year's same month comes with the trend at no extra cost. The previous month is the default; `?compare=year` switches to the same month last year, a link rather than a client-side switch, so it works without JavaScript and keeps the month picker's links simple.
- **Totals compared** are the full ones (with expected and estimated parts), the same figures the dashboard shows for each month (AC-9.5), with a note naming the month that includes estimates.
- **A month before the house's first data** gives "nothing to compare with" (AC-9.4): `monthTotals` already answers `null` for it.
- **Alternatives:** comparing real spending only (the dashboard's own figures for those months would then differ from the comparison's).

## R14. A category's page (User Story 10)

- **Decision:** `/money/categories/<id>?month=YYYY-MM` and a query, `getCategoryHistory(tx, categoryId, month)`:
  - the category's total and hatched part for each of the 12 months ending at `month`, from `monthTotals` (the same 12 months as the trend);
  - the budget that applied each month, from `finance.budgets` (R1), read in one query of the category's rows;
  - the 12 months' total, and the monthly average over months that have data (not before the house's first month, and not after the current month), rounded to the nearest agora.

  It opens from a budget bar and from an "Over time" link beside the expense list's category filter (AC-10.4). Each column links to that month's filtered list. A hidden category works the same; a deleted one is "not found" (AC-10.5).
- **Alternatives:** a bottom sheet on the dashboard (no address to come back to, and too cramped for 12 columns and a line on a phone).

## R15. Charts on a tag's page (User Story 11)

- **Decision:** spec 003's `/money/tags/<id>` keeps `getTagSummary` unchanged and draws its existing figures:
  - `byCategory` as a `PieChart`, each row opening the tag's expenses in that category (a filter on the same page, `?category=`);
  - `byMonth` as a single-series `TrendChart` from the tag's first month to its last, months in between with nothing shown as empty columns;
  - `must` and `niceToHave` as the `ShareBar`.

  While `dashboard` is off in production the page stays exactly as spec 003 built it (lists only). A tag never has expected or estimated amounts (a bill doesn't pass tags on), so nothing is hatched (AC-11.2).
- **Alternatives:** a 12-month window for tags (a long project would be cut).

## R16. The year view (User Story 12)

- **Decision:** `/money/year?year=YYYY` and a query, `getYear(tx, year)`:
  - `monthTotals` for January to December of that year, in the house's time zone;
  - the year's income, expenses, what's left, expected and estimated: the sums of the twelve months (months with no data count as nothing), so they equal the dashboard's months to the agora (SC-009);
  - must and nice-to-have, summed the same way;
  - per category: the year total and the monthly average over the months "with data so far" (from the house's first month with data, up to the current month or December), largest total first;
  - the twelve months as the trend's chart, each column opening the dashboard on its month.

  The year picker goes from the house's first year with data to the current year, or the next year when it already has expected bills or future-dated expenses. The dashboard has a "Year" link next to the month picker. The money section bar doesn't change (spec 006, AC-5.1).
- **Alternatives:**
  - the last 12 months (the dashboard's trend already is that);
  - a financial year that starts in another month (Israeli households report by calendar year);
  - a sixth money section (one more tab on a narrow phone for a screen opened a few times a year).
