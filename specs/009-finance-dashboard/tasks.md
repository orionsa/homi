---
description: "Tasks for spec 009 — Finance dashboard and monthly budgets"
---

# Tasks: Finance dashboard and monthly budgets

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/routes.md](contracts/routes.md), [contracts/finance-module.md](contracts/finance-module.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution IV).
- Every acceptance criterion of this spec appears in the name of at least one automated test, with the spec number first: `"009 AC-2.3 a jump past both thresholds sends only the 100% alert"` (decision #54).
- `npm run check:ac` requires a criterion's test once a ticked task lists it under **Covers**, and every criterion once all tasks are ticked.
- No manual-only exceptions are expected. Budget alerts reach phones through spec 008's sending, whose real-phone check is already on [docs/pre-production-checks.md](../../docs/pre-production-checks.md); nothing new goes there (plan, constitution check IV).
- Integration tests never call Apple or Google: spec 008's fake push service records what would have been sent.

**Organization**: one task = one pull request on branch `009-finance-dashboard/<task-id>` into `main`, or a batch of consecutive tasks when the product owner calls `/batch-tasks` (constitution 3.0.0).
- **Order:** the plan's build order. First the tables, the rules and the numbers, with no screens. Then budgets and alerts, then the chart components, then the screens.
- **Most stories** are split into a module task (functions and integration tests) and a screens task.
- **User Story 8** (only the house's adults, and the switch) is built into every task and checked across everything in T018.

**Story order**: by the plan, not strictly by priority. The chart components (T009–T010) come before the dashboard (US3–US4) because every screen draws with them. US9–US12 need the components and, except the tag charts, the dashboard.

**"(… part)" in Covers**: the task builds and tests that part of the criterion; a later task finishes it. The test it adds already carries the criterion's id.

**Release switch** (`dashboard`, research R11):
- **Every new page** (`/money/settings/budgets`, `/money/categories/[id]`, `/money/year`) calls `requireReleased("finance")` and `requireReleased("dashboard")`; every new action checks both.
- **Every new part of an existing page** (the dashboard on `/money`, the Budgets row in money settings, the charts on a tag page, Today's budget section) shows only when `isReleased("dashboard")`; otherwise the page is exactly as before.
- **`checkBudgetAlerts`** does nothing in production while `dashboard` or `notifications` is off (T008).
- **"Budget alerts"** in personal settings follows the catalog's feature (`dashboard`), through spec 008's existing filter.
- Locally and on previews every switch is on.

**The old month summary** stays in the code behind the switch until the owner turns `dashboard` on in production; T020 removes it then (research R11).

**Owner first**: nothing. No keys, accounts or provider settings are needed (plan, "Owner actions"). T020 waits for the owner to turn `dashboard` on in production.

**How to read a task**: the checklist line says what and where. The indented block says what must be merged first (**Blocked by**), which acceptance criteria it covers, the files, its own acceptance criteria, its tests, and the steps you run before ticking the pull request's checklist.

---

## Phase 1: Setup

No setup task. The plan (PR #136) and this list are the setup. No new package (decision #90).

---

## Phase 2: Foundational (tables, rules, one set of numbers)

**Purpose**: the two tables and the switch, the pure budget rules, `monthTotals` shared with spec 003's month summary, and the dashboard's query. No screens; nothing visible in production.

**Independent test**: `npm run test:db && npm run test:integration && npm run test:unit` pass, including the new `009 AC-…` tests, and spec 003's month-summary tests pass unchanged.

- [x] T001 Add the budgets tables, their rules and the `dashboard` switch in supabase/migrations/0031_budgets.sql
  - **Blocked by**: none (the plan, PR #136, is merged)
  - **Covers**: AC-8.1 (database part), AC-8.3 (database part)
  - **Files**:
    - supabase/migrations/0031_budgets.sql, supabase/tests/budgets.test.sql;
    - src/lib/db/types.ts (regenerated with `npm run db:types`);
    - src/lib/release-switches.ts (`FEATURES` gains `"dashboard"`) and tests/integration/release.test.ts (the switch row, off);
    - tests/integration/isolation.test.ts (both new tables), tests/integration/fixtures.ts and tests/e2e/fixtures.ts (clean-up of both tables; one row in each for isolation);
    - docs/architecture/data-model.md only if the built tables differ from it (it was updated with the plan).
  - **Acceptance criteria**:
    - `finance.budgets` and `finance.budget_alerts_sent`, each through `platform.enable_household_table`, with `unique (house_id, id)` and the same grants and REST exclusion as finance's other tables.
    - Field rules exactly as in [data-model.md](data-model.md):
      - `budgets.category_id` (composite key to `finance.categories`, decision #61), `budgets.starts_on` (first day of a month), `budgets.amount` (null, or more than 0); unique index `budgets_once`;
      - `budget_alerts_sent.category_id` (composite key), `budget_alerts_sent.month` (first day of a month), `budget_alerts_sent.threshold` (80 or 100); unique index `budget_alerts_sent_once`.
    - `platform.release_switches` row `dashboard`, off.
  - **Tests**:
    - pgTAP (supabase/tests/budgets.test.sql): each check (a 15th of the month, an amount of 0, a threshold of 90 are refused), both unique indexes (a soft-deleted budget row frees its month), and each composite key refusing a category of the other house.
    - pgTAP "009 AC-8.3 a budget change is in the house's audit log with who made it, and a budget can't be hard-deleted".
    - Integration "009 AC-8.1 a member of House A can't read or change House B's budgets or alerts sent" (read, insert, update, soft delete, over both tables).
    - The convention test passes for both tables; release.test.ts finds the `dashboard` row.
  - **How to test manually**: `npm run db:reset && npm run test:db`: passes. In local Supabase Studio, `finance` has `budgets` and `budget_alerts_sent`, and the switch `dashboard` is off.

- [x] T002 [P] Add the budget rules: a month's budget, thresholds, percent and tone, in src/modules/finance/arithmetic/budgetMonth.ts
  - **Blocked by**: none
  - **Covers**: AC-1.3 (rule part), AC-2.3 (rule part), AC-4.3 (rule part), AC-4.6 (rule part)
  - **Files**: src/modules/finance/arithmetic/budgetMonth.ts and budgetMonth.test.ts
  - **Acceptance criteria**:
    - `budgetFor(rows, month)`: the amount of the row with the latest `starts_on` on or before the month, or null when there's none or its amount is null (research R1).
    - `thresholdsReached(spent, budget)`: `[]`, `[80]` or `[80, 100]`, compared in whole agorot (`spent * 100 >= budget * 80`), no rounding (research R3).
    - `alertToSend(claimed)`: 100 when 100 was newly claimed, else 80 when 80 was, else none (AC-2.3).
    - `budgetPercent(spent, budget)`: rounded down. `budgetTone(spent, budget)`: `normal` under 80%, `warning` from 80%, `over` above 100% (contracts, `BudgetProgress`).
  - **Tests**:
    - Unit "009 AC-1.3 a changed budget applies from its month on and earlier months keep theirs".
    - "009 AC-4.6 a past month uses the budget that applied then", including a null row ending a budget and a later row starting one again.
    - "009 AC-2.3 a jump past both thresholds sends only the 100% alert".
    - "009 AC-4.3 the tone is warning from 80% and over above 100%", at 79.99%, 80%, 100% and 100.01% of ₪800.
  - **How to test manually**: `npm run test:unit -- budgetMonth`: passes.

- [x] T003 Split the month summary into `monthTotals` for one or many months, in src/modules/finance/queries/monthTotals.ts
  - **Blocked by**: none
  - **Covers**: AC-3.2 (module part), AC-3.5 (module part), AC-3.8 (module part)
  - **Files**:
    - src/modules/finance/queries/monthTotals.ts (new), src/modules/finance/queries/getMonthSummary.ts (now calls it);
    - src/modules/finance/arithmetic/trend.ts and trend.test.ts (a month's trend figures and the empty months);
    - tests/integration/finance-summary.test.ts (spec 003's tests unchanged, plus the new ones).
  - **Acceptance criteria**:
    - `monthTotals(tx, house, months)` answers spec 003's `MonthSummary` for each month asked, from one grouped query over `expense_months`, one over income entries, one `loadBills` and `summarizeMonth` per month (research R5), and `null` for a month before the house's first month with any expense row or income entry. (As built: it takes the caller's house, `{ id, timeZone }` from `requireMember`, because the unpaid bills' parts need the house's today.)
    - `getMonthSummary` answers exactly what it did before, through the same code. (As built: both call `monthSummaries`, in the same file, which answers every month's full summary and the house's first month; `monthTotals` turns the months before it into `null`. `getMonthSummary` keeps answering a full summary for those months, as before: zeros plus any unpaid bills.)
    - `trend.ts`: from a `MonthSummary` or `null`, the trend's `{ income, expenses, notYetReal, left }` or `null` (contracts, `Dashboard.trend`).
  - **Tests**:
    - Spec 003's month-summary tests pass unchanged (the point of this task).
    - Integration "009 AC-3.2 monthTotals over 12 months equals getMonthSummary for each of them, to the agora", over seeded months with a refund, a spread bill and an estimate.
    - "009 AC-3.8 a refund in April for a February expense lowers February only".
    - Unit "009 AC-3.5 months before the house's first data are empty, not zero".
  - **How to test manually**: `npm run test:integration -- finance-summary`: passes. `npm run dev` and open Money: the month summary shows the same numbers as before this change.

- [x] T004 Add `getBudgetProgress`, `listTagTotals`, stores, upcoming large expenses and `getDashboard` to the finance module
  - **Blocked by**: T001, T002, T003
  - **Covers**: AC-3.2 (module part), AC-4.1 (module part), AC-4.2 (module part), AC-4.4 (module part), AC-4.6 (module part), AC-5.1 (module part), AC-5.2 (module part), AC-5.3 (module part), AC-6.1 (module part), AC-6.2, AC-6.3 (module part), AC-8.2 (module part)
  - **Files**:
    - src/modules/finance/queries/{getBudgetProgress,getDashboard}.ts (new), src/modules/finance/queries/tags.ts (`listTagTotals`), src/modules/finance/queries/storeTotals.ts and src/modules/finance/arithmetic/upcoming.ts (+ upcoming.test.ts);
    - src/modules/finance/index.ts (the new exports and types of [contracts/finance-module.md](contracts/finance-module.md));
    - tests/integration/dashboard.test.ts (new);
    - scripts/measure-speed.ts (a dashboard page in the measured list) and its test.
  - **Acceptance criteria**:
    - As in [contracts/finance-module.md](contracts/finance-module.md) for `getBudgetProgress`, `listTagTotals` and `getDashboard`, except `compare` and `comparison`, which T014 adds (`getDashboard` asks `monthTotals` for the 12 months of the trend here).
    - `getBudgetProgress`: each category with a budget that month, its spent amount the category's month total (real, expected and estimated), its not-yet-real part, percent and tone (T002), hidden categories included and deleted ones left out (research R1), largest percent first; the total line, or null with no budgets.
    - Stores per research R7: spending, trips counted by `source_id` of `source = 'shopping'` expenses, the average over trip expenses only, rounded to the nearest agora.
    - Tags per research R8: not archived or deleted, all-time total, ₪0 tags included, largest first.
    - Upcoming per research R9: open periods of yearly and every-2-months bills due in the 3 months after the current one, soonest first then by name; `[]` unless the picked month is the current month.
    - `range` for the month picker per research R5. (As built: `last` is the later of this month and the last month with an expense row; unpaid bills count only once their month has begun, so they never reach past this month.)
    - (As built: a store whose month comes to ₪0, every expense there refunded, isn't listed; with no store spending the part is hidden, AC-5.4.)
    - Everything in one transaction, for the caller's house only.
  - **Tests**:
    - Integration "009 AC-3.2 the dashboard's tiles equal spec 003's month totals to the agora", on hand-worked months with refunds, spread bills and estimates (SC-003).
    - "009 AC-4.2 a budget bar's spent amount equals the category's month total", "009 AC-4.1 budgets are listed largest percentage first", "009 AC-4.4 the total line sums budgeted categories only", "009 AC-4.6 a past month uses the budget that applied then".
    - "009 AC-5.1 stores are listed by spending, largest first", "009 AC-5.2 a store's average counts only its trips' expenses", "009 AC-5.3 tags show all-time totals and leave out archived tags".
    - Unit and integration "009 AC-6.1 upcoming lists yearly and every-2-months payments in the next 3 months, soonest first", "009 AC-6.2 an ended bill or a skipped payment isn't listed", "009 AC-6.3 a past month has no upcoming list".
    - "009 AC-8.2 the dashboard reads only the caller's house".
    - measure-speed's test lists the dashboard page.
  - **How to test manually**: `npm run test:integration -- dashboard`: passes. Optional, with a preview link: `npm run measure:speed` includes the dashboard page (no checkbox; the dashboard is drawn from T011 on).

**Checkpoint**: the numbers exist and are tested; nothing is visible yet.

---

## Phase 3: User Story 1 — Setting a monthly budget (P1) 🎯 MVP

**Goal**: adults set, change and remove a category's budget from this month on.

**Independent test**: on a preview link, set two budgets, change one, remove one and undo, and check the list (quickstart, scenario 1).

- [x] T005 [US1] Add `setBudget`, `removeBudget` and `listBudgets` to the finance module
  - **Blocked by**: T001, T002
  - **Covers**: AC-1.2 (module part), AC-1.3 (module part), AC-1.4 (module part), AC-1.5 (module part), AC-8.3 (module part)
  - **Files**: src/modules/finance/commands/budgets.ts (new), src/modules/finance/queries/listBudgets.ts (new), src/modules/finance/schemas.ts (`setBudgetSchema`, `removeBudgetSchema`) and schemas.test.ts, src/modules/finance/errors.ts (`no-budget`) and errors.test.ts, src/modules/finance/index.ts, messages/he.json, messages/en.json (`financeErrors.no-budget`, where every finance error's text is), tests/integration/budgets.test.ts (new)
  - **Acceptance criteria**:
    - As in [contracts/finance-module.md](contracts/finance-module.md) for `setBudget`, `removeBudget` and `listBudgets`.
    - `setBudget` validates `data-model.md` `budgets.amount` through finance's `amountSchema`, then inserts or updates the row for the house's current month (`budgets.starts_on`); earlier rows are never changed.
    - `removeBudget` writes a null amount for this month and answers the previous amount; `no-budget` when there's none this month.
    - `listBudgets`: categories that aren't deleted, in the house's order; hidden ones only when they have a budget this month (AC-1.1, AC-1.5).
    - `setBudget` doesn't call `checkBudgetAlerts` yet; T008 adds that.
  - **Tests**:
    - Integration "009 AC-1.2 a new budget applies from this month and earlier months have none".
    - "009 AC-1.3 changing a budget leaves earlier months' amounts".
    - "009 AC-1.4 removing a budget ends it from this month, and setting the old amount back restores the month" (the undo path).
    - "009 AC-1.5 a hidden category keeps its budget and is listed apart".
    - "009 AC-8.3 every budget change is in the audit log, and removing deletes no row".
    - Refusals: another house's category and a deleted one are `not-found`; ₪0 is `invalid`.
  - **How to test manually**: `npm run test:integration -- budgets`: passes.

- [x] T006 [US1] Build money settings → Budgets at /money/settings/budgets
  - **Blocked by**: T005
  - **Covers**: AC-1.1, AC-1.2, AC-1.3, AC-1.4, AC-1.5, AC-1.6, AC-8.5 (budgets settings part)
  - **Files**: src/app/(app)/(shell)/money/settings/budgets/{page.tsx,BudgetsList.tsx,actions.ts} (new), src/app/(app)/(shell)/money/settings/page.tsx (the Budgets row, only while `dashboard` is released), src/app/(app)/(shell)/money/release-gate.test.ts (the new page and actions check `dashboard` too), messages/he.json, messages/en.json (`money.budgets.*`, `money.settingsPage.budgets*`), tests/e2e/money-budgets.spec.ts (new), tests/e2e/production/money.spec.ts, tests/e2e/shell/money-screens.ts
  - **Acceptance criteria**:
    - The screen of [contracts/routes.md](contracts/routes.md) (`/money/settings/budgets`): the line "changes apply from this month on"; categories in order with their budget or "No budget"; "Hidden categories with a budget" when there are any; a `BottomSheet` with `AmountInput`, Save and "Remove budget"; the undo toast after removing (as spec 003's `UndoDelete`).
    - Actions validate with finance's schemas, run in one user transaction and revalidate `/money`, `/money/settings/budgets` and `/`; errors come back as `financeErrors.*` keys (where every finance error's text is).
    - The setup checklist and money setup are unchanged (AC-1.6).
    - Phone first; at 1024 px and wider the list keeps the settings screens' width.
  - **Tests**:
    - E2E (phone, he and en) "009 AC-1.1 Budgets lists the house's categories in order with their budget or No budget".
    - "009 AC-1.2 an adult sets a budget in shekels and agorot", "009 AC-1.3 changing it shows the new amount", "009 AC-1.4 removing it can be undone from the toast", "009 AC-1.5 a hidden category with a budget is under Hidden categories with a budget".
    - "009 AC-1.6 the setup checklist and money setup say nothing about budgets".
    - Production e2e "009 AC-8.5 with dashboard off, Budgets isn't in money settings and its address is page not found"; release-gate.test.ts covers the new page and actions. (As built: production-mode tests share one database and run side by side, so they never turn `finance` on; there both money settings and Budgets answer "page not found". That money settings leaves out the Budgets row while only `dashboard` is off is checked on the code by release-gate.test.ts, "009 AC-8.5 Budgets' page and actions answer page not found while dashboard is off".)
    - tests/e2e/shell/money-screens.ts lists Budgets, so the desktop layout checks cover its width.
  - **How to test manually** (preview link):
    1. Money → Settings: there's a Budgets row. Open it: categories in your house's order, each "No budget".
    2. Give Gifts ₪500.50 and save: its row shows ₪500.50.
    3. Change it to ₪600: the row shows ₪600.
    4. Remove it: the toast offers Undo; tap it and it's back at ₪600. Remove it again.
    5. Hide a category that has a budget (Settings → Categories): it moves under "Hidden categories with a budget".
    6. The setup checklist has no budget step.
    7. Switch to English and repeat step 2 for another category.

**Checkpoint**: budgets can be set; nothing uses them yet.

---

## Phase 4: User Story 2 — Budget alerts at 80% and 100% (P1)

**Goal**: every adult hears when a category's real spending this month reaches 80% and 100% of its budget, once each.

**Independent test**: on a preview link, quickstart scenario 2.

- [x] T007 [US2] Add the `budget_alert` notification type: migration 0032, the catalog and its texts
  - **Blocked by**: T001
  - **Covers**: AC-2.9 (catalog part), AC-8.4
  - **Files**: supabase/migrations/0032_budget_alert_type.sql, supabase/tests/notifications.test.sql, src/lib/db/types.ts (regenerated), src/modules/notifications/rules/catalog.ts and catalog.test.ts, src/modules/notifications/messages.ts and its test, messages/he.json, messages/en.json (`notifications.text.budget_alert.*`, and "Budget alerts" as `profile.notifications.types.budget_alert`, where the other settings' names are), src/app/(app)/(shell)/profile/notifications/TypesForm.tsx (the type list)
  - **Acceptance criteria**:
    - `notifications.is_type` accepts `budget_alert`; so do `queue.type` and `preferences.type` through it.
    - The catalog per [contracts/finance-module.md](contracts/finance-module.md), "Notifications catalog": in `NOTIFICATION_TYPES` and `SETTING_TYPES`, its feature `dashboard`, no actions, and its values' Zod schema per [data-model.md](data-model.md) `notifications.is_type` (the `budget_alert` values: `threshold`, `category`, `percent`, `spent`, `budget`).
    - `messages.ts` writes research R4's three texts in he and en, the category from its key (translated) or as typed, amounts in the app's usual format (₪800.00). The link, `/money?month=YYYY-MM`, is set by `checkBudgetAlerts` when it enqueues (T008), as every other type's link is set by its caller.
  - **Tests**:
    - pgTAP: `budget_alert` is accepted in `queue` and `preferences`.
    - Unit "009 AC-8.4 a budget alert's text holds only the category, the percentage and the amounts".
    - Unit: the three texts in both languages (82%, exactly 100%, ₪810 of ₪800); a default category in English, the house's own name as typed; the catalog's feature is `dashboard`.
    - Unit "009 AC-2.9 Budget alerts is a setting type that follows the dashboard switch".
  - **How to test manually**: `npm run db:reset && npm run test:db && npm run test:unit -- notifications`: pass.

- [x] T008 [US2] Check budget alerts after every money change, in src/modules/finance/budget-alerts.ts
  - **Blocked by**: T005, T007
  - **Covers**: AC-2.1, AC-2.2, AC-2.3, AC-2.4, AC-2.5, AC-2.6, AC-2.7, AC-2.8, AC-2.9, AC-8.5 (alerts part)
  - **Files**:
    - src/modules/finance/budget-alerts.ts (new) and budget-alert-callers.test.ts (new). No separate budget-alerts.test.ts: its rules are T002's unit-tested `thresholdsReached`, `alertToSend` and `budgetPercent`, and the function itself is a database query, tested in tests/integration/budget-alerts.test.ts;
    - the commands that now call it: src/modules/finance/commands/{createExpense,updateExpense,deleteExpense,restoreExpense,refunds,confirmBillPeriod,createShoppingExpenses,categories,budgets}.ts;
    - tests/integration/budget-alerts.test.ts (new);
    - tests/e2e/notifications-settings.spec.ts ("Budget alerts" in the list).
  - **Acceptance criteria**:
    - `checkBudgetAlerts(tx, categoryIds)` as in [contracts/finance-module.md](contracts/finance-module.md) and research R3: current month only, real spending only, claims in `budget_alerts_sent` (`data-model.md` `budget_alerts_sent.threshold`, `budget_alerts_sent.month`) with `on conflict do nothing`, one `enqueue` per category with the newest claimed threshold, to `identity.listAdults` with `actorMemberId: null`.
    - Called at the end of every command listed in the contract's "Changed commands", and by `setBudget`, inside their transactions; `updateExpense` passes the old and new category, `deleteCategory` the category its expenses move to.
    - Does nothing in production while `dashboard` or `notifications` is off (read as spec 008's `enqueue` reads its switch).
  - **Tests**:
    - Integration "009 AC-2.1 reaching 80% alerts every adult with the category, percent and budget".
    - "009 AC-2.2 reaching 100% alerts over budget with the spending and the budget".
    - "009 AC-2.3 a jump past both thresholds sends only the 100% alert and 80% never follows".
    - "009 AC-2.4 dropping under a threshold and crossing it again sends nothing new that month".
    - "009 AC-2.5 the adult who caused it gets it too".
    - "009 AC-2.6 expected and estimated amounts don't count toward alerts".
    - "009 AC-2.7 a change in a past month alerts nothing".
    - "009 AC-2.8 a budget set below this month's spending alerts at once, unless already sent".
    - Two changes saved at the same moment send one alert; a change that fails sends and records nothing (FR-015); both switches off in production mode record nothing (AC-8.5); a refund, a confirmed bill, a shopping trip and a moved category each alert.
    - Unit budget-alert-callers.test.ts: fails when a finance command that writes month rows, refunds or budgets doesn't call `checkBudgetAlerts` (as spec 007's removal-callers check).
    - E2E "009 AC-2.9 Budget alerts appears in personal settings and can be turned off".
  - **How to test manually** (preview link, two browsers as House A's two adults, notifications on in both):
    1. As adult 1, set Pets to ₪100 (Money → Settings → Budgets). Add a ₪79 Pets expense: no alert.
    2. Add ₪2 more: both browsers get "Pets is at 81% of its ₪100.00 budget", adult 1 included. Tap it: Money on this month.
    3. Add ₪30: both get "Pets is over budget: ₪111.00 of ₪100.00". Add ₪5: nothing new.
    4. Refund ₪40 on the ₪79 expense, then add ₪10: nothing new.
    5. Set Toys to ₪50 and add a ₪60 Toys expense: only the over-budget alert.
    6. Add a ₪500 Pets expense dated last month: nothing.
    7. As adult 2, Profile → Notifications: "Budget alerts" is there; turn it off. Cross a threshold in another category: adult 2 sees it in the list but gets no phone notification.

**Checkpoint**: budgets and alerts work end to end; the dashboard isn't drawn yet.

---

## Phase 5: Chart components (shared by US3–US4 and US9–US12)

**Purpose**: the six components of research R6 in `@/ui` and the gallery. They draw what they're given; no money rules.

- [x] T009 [P] Add `ProgressBar`, `ShareBar` and `ChartTable`, with the hatched pattern, to src/ui/components/
  - **Blocked by**: none
  - **Covers**: AC-3.6 (component part), AC-3.9 (component part), AC-4.3 (component part)
  - **Files**: src/ui/components/{ProgressBar,ShareBar,ChartTable}.tsx and their tests, src/ui/hatch.ts (the hatch's measurements and its CSS background), src/ui/components/chart-parts.tsx (chart colours, `sharesOf`, and the hatch as an SVG pattern, for T010), src/ui/index.ts, src/app/dev/ui/sections/MoneySection.tsx and page.tsx (gallery), messages/he.json, messages/en.json (`ui.chart.*`: "estimated", "Over budget by …", the hidden tables' headers; the gallery's names and samples), tests/e2e/money-components.spec.ts, tests/e2e/gallery.spec.ts (the two components in its list; the palette check accepts the accent's tint under a hatched part), docs/architecture/ui-components.md (the components, change log)
  - **Acceptance criteria**:
    - `ProgressBar`: `value`, `max`, `estimate` (hatched), `tone` (`normal`, `warning`, `over`); `over` shows "Over budget" in words; past 100% the bar is full and says by how much.
    - `ShareBar`: one bar in two parts with each part's amount and share as text.
    - `ChartTable`: a visually hidden table of rows and columns with formatted amounts; hatched amounts say "estimated".
    - One hatch pattern for every chart (research R6). Colours from the design tokens. Logical start and end only.
  - **Tests**:
    - Unit "009 AC-4.3 an over-budget bar says Over budget in words, not only by colour".
    - Unit "009 AC-3.6 the estimated part is hatched and labelled estimated".
    - Unit "009 AC-3.9 every chart value is in its hidden table as text", for `ShareBar` and `ProgressBar`.
    - E2E gallery: each component at phone size in he (filled from the right) and en.
  - **How to test manually**: `npm run dev`, open `/dev/ui` → Money: progress bars at 40%, 85% (warning) and 110% ("Over budget") with a hatched part, and a must vs. nice split bar. Switch to Hebrew: they fill from the right.

- [x] T010 [P] Add `PieChart`, `TrendChart` and `ComparisonBars` to src/ui/components/
  - **Blocked by**: T009
  - **Covers**: AC-3.3 (component part), AC-3.5 (component part), AC-3.6 (component part), AC-3.9 (component part)
  - **Files**: src/ui/components/{PieChart,TrendChart,ComparisonBars}.tsx and their tests, src/ui/components/ChartTable.tsx (its table now sits in a hidden box: a table ignores `sr-only`'s width and widened the page), src/ui/index.ts, src/app/dev/ui/sections/MoneySection.tsx and page.tsx, messages/he.json, messages/en.json (`ui.chart.*`, the gallery's samples), tests/e2e/money-components.spec.ts, tests/e2e/gallery.spec.ts (the three in its list), docs/architecture/ui-components.md
  - **As built**: the trend's legend gives the last month's income, expenses, estimated part and what's left (on a phone there's no room for twelve amounts; every month's are in the hidden table; a month's link is named with the month). A month's column is narrower than 44 px on a phone when it's a link: T011 should check that against the tap-target rule (the gallery's columns aren't links).
  - **Acceptance criteria**:
    - `PieChart`: slices as SVG arcs in the given colours with hatched parts; the legend rows under it (name, amount, share) are the tap targets, each an optional link.
    - `TrendChart`: groups of income and expenses columns with the expenses' hatched part on top, and what's left as a marker with its amount; empty months drawn as gaps; a **single-series** mode with an optional **reference line** that steps month to month, and words on columns above it (research R6, R14); each column an optional link. Months follow the reading direction: in Hebrew the oldest is on the right.
    - `ComparisonBars`: a row per item with a bar up or down from zero, the change in shekels and percent, or "new".
    - Each draws a `ChartTable` with the same numbers.
  - **Tests**:
    - Unit "009 AC-3.3 a pie's slices are drawn in proportion and its rows link where they're told".
    - Unit "009 AC-3.5 the trend draws empty months as gaps, not zero columns".
    - Unit "009 AC-3.6 the trend's and the pie's estimated parts are hatched".
    - Unit "009 AC-3.9 every chart value is in its hidden table as text", for all three.
    - E2E gallery: the trend's oldest month is at the start in both directions (right in he, left in en).
  - **How to test manually**: `/dev/ui` → Money: a pie with a hatched slice and its rows; a 12-month trend with two empty months and a hatched column; a single series with a stepping budget line; comparison bars up and down with one "new". In Hebrew, the trend's oldest month is on the right.

---

## Phase 6: User Stories 3 and 4 — The dashboard and its budgets (P1)

**Goal**: the month at a glance, with a budget bar per category, at the top of the money screen.

**Independent test**: on a preview link, quickstart scenario 3, steps 1–7 and 11–13.

- [x] T011 [US3] [US4] Draw the dashboard at the top of /money behind the `dashboard` switch
  - **Blocked by**: T004, T006, T010
  - **Covers**: AC-3.1, AC-3.2, AC-3.3, AC-3.4, AC-3.5, AC-3.6, AC-3.7, AC-3.8, AC-3.9, AC-4.1, AC-4.2, AC-4.3, AC-4.4, AC-4.5, AC-4.6, AC-8.2, AC-8.5 (dashboard part)
  - **Files**: src/app/(app)/(shell)/money/page.tsx and MoneyScreen.tsx (the dashboard in place of the month summary while released), src/app/(app)/(shell)/money/dashboard/{Dashboard,SummaryTiles,CategoryPie,MustShare,BudgetBars,Trend,EmptyMonth}.tsx (new), messages/he.json, messages/en.json (`money.dashboard.*`), tests/e2e/money-dashboard.spec.ts (new), tests/e2e/money-summary.spec.ts (runs with the switch off, as production), tests/e2e/production/money.spec.ts, docs/product/ui-ux.md only if the layout differs from what the plan wrote
  - **Acceptance criteria**:
    - The order and layout of [contracts/routes.md](contracts/routes.md) (`/money`) parts 1–5, the empty month, and the expense list under it on the same month picker; one column on phones, the spec 006 columns from 1024 px with the trend across the full width.
    - Pie rows open `?month=…&category=<id>#month-expenses`.
    - Budgets: bars from `getBudgetProgress`, the total line, and "No budgets set" linking to Budgets.
    - While `dashboard` is off: spec 003's month summary exactly as before.
  - **Tests**:
    - E2E (phone he and en, and desktop) on seeded months: "009 AC-3.1 the dashboard opens on this month and follows the month picker with the list under it", "009 AC-3.2 the tiles show the month's income, expenses, what's left and the estimated part", "009 AC-3.3 a pie row opens the list filtered to its category", "009 AC-3.4 must plus nice-to-have equals the expenses", "009 AC-3.5 the trend has 12 months ending at the picked month", "009 AC-3.6 the electricity estimate is hatched and labelled", "009 AC-3.7 an empty month offers adding an expense", "009 AC-3.8 a later refund lowers its expense's month on the dashboard", "009 AC-3.9 the pie's and trend's amounts are readable in their tables".
    - "009 AC-4.1 budget bars show spent, budget, percent and what's left or over", "009 AC-4.2 a bar's spent amount equals the pie row's", "009 AC-4.3 an over-budget bar says Over budget", "009 AC-4.4 the total line is shown", "009 AC-4.5 a month without budgets links to Budgets", "009 AC-4.6 a past month's bar uses its old budget".
    - "009 AC-8.2 House B's dashboard shows nothing of House A".
    - "009 AC-8.5 with dashboard off, Money shows the old month summary": in src/app/(app)/(shell)/money/release-gate.test.ts, on the page's code, because the production-mode copy keeps `finance` off and /money is "page not found" there (as T006 did for Budgets).
    - As built: tests/e2e/money-summary.spec.ts runs on the dashboard locally (the same sections and numbers); its must/nice check reads the `must-or-nice` section. The desktop layout is covered by tests/e2e/shell/layouts.spec.ts (006 AC-2.3), whose section ids the dashboard keeps. The trend sits above the list in the wide column (contracts/routes.md updated). Budget bars say "Close to budget" from 80% as well as the bar's tone.
  - **How to test manually** (preview link, House A):
    1. Open Money: from the top, the tiles, the pie and its rows, must vs. nice-to-have, Budgets, the trend, then the expense list.
    2. The pie's rows add up to the expenses tile; must plus nice-to-have equals it too.
    3. The electricity estimate is hatched in the pie, in Bills' bar and in this month's trend column, and the tiles say how much is estimated.
    4. Tap Supermarket under the pie: the list below shows only Supermarket.
    5. Food out's bar says "Over budget"; Supermarket's is in the warning tone.
    6. Move the picker back a few months: everything follows; on a month before Food out's change, its bar uses ₪800.
    7. Move to a month 13 months back: the trend's earlier months are empty, not ₪0.
    8. Pick an empty future month: "Nothing in this month yet" with "+ Expense".
    9. Find the February expense refunded in April: February's slice and bar are lower by it, April's unchanged.
    10. On a laptop-width window: the dashboard sits beside the list as the month summary did; nothing overflows. Switch to English: the same.
    11. Optional: VoiceOver reads the pie's and trend's amounts (no checkbox).

---

## Phase 7: User Stories 5 and 6 — Stores, tags and upcoming large expenses (P2)

- [x] T012 [US5] [US6] Add Stores, Tags and Upcoming large expenses to the dashboard
  - **Blocked by**: T011
  - **Covers**: AC-5.1, AC-5.2, AC-5.3, AC-5.4, AC-6.1, AC-6.3, AC-6.4
  - **Files**: src/app/(app)/(shell)/money/dashboard/{Stores,Tags,Upcoming}.tsx (new) and Dashboard.tsx, messages/he.json, messages/en.json, tests/e2e/money-dashboard.spec.ts
  - **Acceptance criteria**:
    - Part 6 of [contracts/routes.md](contracts/routes.md) (`/money`): Stores with spending, trips and average per trip (spending only without trips, or while `shopping` isn't released); Tags each opening `/money/tags/<id>`; Upcoming each opening `/money/bills/<id>`, "about" on an estimate, only on the current month.
    - Each part is hidden when empty.
  - **Tests**:
    - E2E "009 AC-5.1 stores are listed by spending", "009 AC-5.2 a store shows trips and average per trip", "009 AC-5.3 a tag shows its all-time total and opens its page", "009 AC-5.4 an empty stores or tags part is hidden".
    - "009 AC-6.1 upcoming lists the yearly and every-2-months bills due in the next 3 months", "009 AC-6.3 a past month has no upcoming part", "009 AC-6.4 an upcoming payment opens its bill".
    - As built: the three parts sit in the side column after Budgets (on phones, before the trend), so the list keeps its place beside them on computers (contracts/routes.md updated). tests/e2e/fixtures.ts gains a store on `addExpenseTo` and `archiveTagIn`.
  - **How to test manually** (preview link, House A):
    1. Money on this month: Stores shows Shufersal with its trips and average per trip; a store with only a hand-entered expense shows only its spending.
    2. Tags shows each active tag's total; the archived one isn't there. Tap one: its page.
    3. Upcoming lists the yearly and every-2-months bills due in the next 3 months, soonest first, "about" on the variable one. Tap one: the bill.
    4. In that bill, skip the listed payment: it's gone from Upcoming.
    5. Move to last month: no Upcoming part.

---

## Phase 8: User Story 7 — Spending against budget on Today (P3)

- [x] T013 [P] [US7] Add the budget section to Today in src/app/(app)/(shell)/TodayBudget.tsx
  - **Blocked by**: T004, T006
  - **Covers**: AC-7.1, AC-7.2, AC-7.3, AC-8.5 (Today part)
  - **Files**: src/app/(app)/(shell)/TodayBudget.tsx (new), src/app/(app)/(shell)/page.tsx, messages/he.json, messages/en.json (`today.budget.*`), tests/integration/today.test.ts, tests/e2e/today.spec.ts (new, or the existing Today checks in home.spec.ts), tests/e2e/production/today.spec.ts
  - **Acceptance criteria**:
    - Research R10: from `getBudgetProgress(tx, currentMonth)`, "This month: ₪… of ₪… budgeted (…%)" and each category at 80% or more (its tone in words), each line opening `/money`.
    - Right after the bills sections; in the second column from 1024 px.
    - Hidden without budgets this month, or while `finance` or `dashboard` isn't released.
  - **Tests**:
    - E2E (phone and desktop) "009 AC-7.1 Today shows the month against budget and the categories at 80% or more", "009 AC-7.2 without budgets the section is hidden", "009 AC-7.3 the section comes right after the bills".
    - Production e2e "009 AC-8.5 with dashboard off, Today has no budget section".
    - As built: the end-to-end checks are in tests/e2e/shell/today.spec.ts, which runs on phones and on a computer screen. No new integration test: Today calls `getBudgetProgress`, whose figures tests/integration/dashboard.test.ts already checks (T004).
  - **How to test manually** (preview link, House A):
    1. Open Today: after the bills, "This month: ₪… of ₪… budgeted (…%)", with Food out and Supermarket under it. Tap a line: Money.
    2. On a laptop-width window, the section is in the second column.
    3. Remove every budget (Money → Settings → Budgets): the section is gone. Undo the last removal: it's back.

---

## Phase 9: User Story 9 — Comparing months (P2)

- [x] T014 [US9] Add "Compared with" to the dashboard: `compareMonths`, the 13-month read and the switch
  - **Blocked by**: T011
  - **Covers**: AC-9.1, AC-9.2, AC-9.3, AC-9.4, AC-9.5, AC-9.6
  - **Files**: src/modules/finance/arithmetic/compareMonths.ts and compareMonths.test.ts (new), src/modules/finance/queries/getDashboard.ts (13 months, `compare`, `comparison`), src/modules/finance/index.ts, tests/integration/dashboard.test.ts, src/app/(app)/(shell)/money/page.tsx (`?compare=`), src/app/(app)/(shell)/money/dashboard/Comparison.tsx (new), messages/he.json, messages/en.json, tests/e2e/money-dashboard.spec.ts
  - **Acceptance criteria**:
    - `compareMonths` per research R13: categories with spending in either month, change in agorot and percent rounded away from zero, `"new"` when the other month had nothing, largest change in shekels first, ties in the house's order.
    - `getDashboard` reads 13 months in the same pass; `comparison` is null when the other month is before the house's first data.
    - Part 7 of [contracts/routes.md](contracts/routes.md) (`/money`): `ComparisonBars` with a two-way switch of links ("Last month", "Same month last year"), a note naming the month that includes estimates, and "nothing to compare with".
  - **Tests**:
    - Unit "009 AC-9.1 categories are ordered by the largest change in shekels", "009 AC-9.3 nothing before says new and nothing now says −100%", rounding away from zero (₪1 on ₪1,000 is +1%, not 0%).
    - Integration "009 AC-9.2 same month last year compares with 12 months earlier", "009 AC-9.4 a month before the house's data has nothing to compare with", "009 AC-9.5 the comparison uses full totals and names the month with estimates", "009 AC-9.6 every compared figure equals the two months' dashboard figures".
    - E2E "009 AC-9.6 the switch moves between last month and last year, and the comparison's amounts are in its table".
    - As built: `getDashboard(tx, month, compare)` takes "month" or "year" (`compareSchema`); `monthSummaries` also answers the house's category order, for ties. "Compared with" sits in the side column after part 6; its switch is a pair of links drawn with `SectionTabs`.
  - **How to test manually** (preview link, House A):
    1. Money on this month: "Compared with last month" lists categories, largest change first. Check two against last month's pie.
    2. A category with nothing last month says "new".
    3. Tap "Same month last year": the figures change; check one category against that month's dashboard.
    4. Pick the house's first month with data: "nothing to compare with".

---

## Phase 10: User Story 10 — One category over time (P2)

- [x] T015 [US10] Add a category's page at /money/categories/[id] with `getCategoryHistory`
  - **Blocked by**: T011
  - **Covers**: AC-10.1, AC-10.2, AC-10.3, AC-10.4, AC-10.5, AC-8.5 (category page part)
  - **Files**: src/modules/finance/queries/getCategoryHistory.ts (new), src/modules/finance/index.ts, tests/integration/dashboard.test.ts (or category-history.test.ts), src/app/(app)/(shell)/money/categories/[id]/page.tsx (new), src/app/(app)/(shell)/money/dashboard/BudgetBars.tsx (a bar opens the page), the expense list's category filter ("Over time" beside it), src/app/(app)/(shell)/money/release-gate.test.ts, messages/he.json, messages/en.json, tests/e2e/money-dashboard.spec.ts, tests/e2e/production/money.spec.ts
  - **Acceptance criteria**:
    - `getCategoryHistory` as in [contracts/finance-module.md](contracts/finance-module.md) and research R14: 12 months from `monthTotals`, the budget per month from the category's `budgets` rows (`budgetFor`, T002), total, and average over months with data (from the house's first month to the current one), rounded to the nearest agora; `not-found` for a deleted or another house's category.
    - The page of [contracts/routes.md](contracts/routes.md) (`/money/categories/[id]`): a single-series `TrendChart` with the budget line, over-budget months marked in words, total and average; each column opens the month's list filtered to the category.
  - **Tests**:
    - Integration "009 AC-10.1 each month's column equals that month's category total", "009 AC-10.2 the budget line follows the budget that applied each month", "009 AC-10.3 the average counts only months with data", "009 AC-10.5 a hidden category's page works and a deleted one's is not found".
    - E2E "009 AC-10.4 a budget bar and Over time open the category's page, and a column opens the filtered list"; the over-budget months say so in words (AC-10.2).
    - Production e2e "009 AC-8.5 with dashboard off, a category's page is page not found".
    - As built: the switch check is also on the page's code in release-gate.test.ts (the production-mode copy has `finance` off). The average is `monthlyAverage` (arithmetic/averages.ts, unit-tested), shared with the year view. A budget bar's category name is the link to the page.
  - **How to test manually** (preview link, House A):
    1. On Money, tap Food out's budget bar: its page shows 12 columns, the budget line stepping from ₪800 to ₪1,000 where it changed, over-budget months marked in words, the total and the average.
    2. Tap a column: Money on that month, filtered to Food out.
    3. Filter the expense list to Supermarket and tap "Over time": Supermarket's page.
    4. Change the address to a made-up id: page not found.

---

## Phase 11: User Story 11 — Charts on a tag's page (P3)

- [x] T016 [P] [US11] Draw a tag's figures as charts on /money/tags/[id]
  - **Blocked by**: T010
  - **Covers**: AC-11.1, AC-11.2, AC-11.3, AC-8.5 (tag charts part)
  - **Files**: src/app/(app)/(shell)/money/tags/[id]/page.tsx and TagCharts.tsx (new), messages/he.json, messages/en.json, tests/e2e/money-tags.spec.ts, tests/e2e/production/money.spec.ts
  - **Acceptance criteria**:
    - Research R15: spec 003's `getTagSummary` unchanged; `byCategory` as a `PieChart` whose rows filter the tag's expenses (`?category=`), `byMonth` as single-series columns from its first to last month (gaps as empty columns), must and nice-to-have as a `ShareBar`; nothing hatched.
    - No charts for a tag without expenses; while `dashboard` is off, the page is exactly spec 003's.
  - **Tests**:
    - E2E "009 AC-11.1 a tag's page shows its pie, month columns and must split, and a pie row filters its expenses", "009 AC-11.2 the charts' amounts equal the tag's lists", "009 AC-11.3 a tag without expenses has no charts".
    - "009 AC-8.5 with dashboard off, a tag's page has only its lists": on the page's code in src/app/(app)/(shell)/money/release-gate.test.ts, because the production-mode copy keeps `finance` off and a tag's page is "page not found" there (tests/e2e/production/money.spec.ts, 003 AC-9.5).
    - As built: the charts are one card above the lists; a month between the first and last with nothing is a ₪0 column. The pie's filter (`?category=`) works only while the charts are shown.
  - **How to test manually** (preview link, House A):
    1. Open the seeded trip tag: a pie, month columns and a must/nice bar above its lists, with the same amounts as the lists.
    2. Tap a pie row: only that category's expenses of the tag.
    3. Create a new tag with no expenses and open it: no charts.

---

## Phase 12: User Story 12 — The year at a glance (P2)

- [x] T017 [US12] Add the year view at /money/year with `getYear`, and the Year link
  - **Blocked by**: T011, T015
  - **Covers**: AC-12.1, AC-12.2, AC-12.3, AC-12.4, AC-12.5, AC-8.5 (year view part)
  - **Files**: src/modules/finance/queries/getYear.ts and src/modules/finance/arithmetic/yearTotals.ts (+ yearTotals.test.ts) (new), src/modules/finance/index.ts, tests/integration/dashboard.test.ts (or year.test.ts), src/app/(app)/(shell)/money/year/page.tsx (new), src/app/(app)/(shell)/money/page.tsx (the Year link beside the month picker), src/app/(app)/(shell)/money/release-gate.test.ts, messages/he.json, messages/en.json, tests/e2e/money-dashboard.spec.ts, tests/e2e/production/money.spec.ts
  - **Acceptance criteria**:
    - `getYear` as in [contracts/finance-module.md](contracts/finance-module.md) and research R16: January–December in the house's time zone, totals the sums of the months' `monthTotals`, categories' totals and averages over months with data so far, largest first, and the year picker's range.
    - The page of [contracts/routes.md](contracts/routes.md) (`/money/year`): tiles, the twelve months as a `TrendChart` (each opening the dashboard on its month), a `ShareBar`, the categories (each opening its page on the year's last month with data). The money section bar shows Month as current.
  - **Tests**:
    - Unit "009 AC-12.4 a category's average counts only the year's months with data so far".
    - Integration "009 AC-12.2 the year's totals equal the sum of its months' dashboard figures", "009 AC-12.5 the year's must and nice-to-have equal the sum of its months'".
    - E2E "009 AC-12.1 the Year link opens this year and the year picker moves", "009 AC-12.3 a month column opens the dashboard on it and empty months are gaps", "009 AC-12.4 a category opens its page", "009 AC-12.5 the year's figures are readable in their tables".
    - Production e2e "009 AC-8.5 with dashboard off, the year view is page not found".
    - As built: a category's average is `null` when none of the year's months so far has data (a future year), and the row then has no average line (contracts/finance-module.md updated). Months before the house's first data, and months ahead with nothing in them, are gaps. The year picker isn't limited to `range`: a year outside it shows gaps and zeros. A "Year" button sits after the month picker on the dashboard. release-gate.test.ts checks the page's gate on the code.
  - **How to test manually** (preview link, House A):
    1. On Money, tap "Year": this year's income, expenses and what's left, the months so far as columns, must vs. nice-to-have and the categories.
    2. Add up the expenses of two or three columns and compare with what they show on their own dashboards.
    3. Pick last year: twelve months. Tap a month: the dashboard on it. Tap a category: its page.

---

## Phase 13: User Story 8 — Only the house's adults, and the switch (P1)

- [x] T018 [US8] Seed House A's budgets and history, sweep access and the switch across spec 009, and update the docs
  - **Blocked by**: T008, T012, T013, T014, T015, T016, T017
  - **Covers**: AC-8.1, AC-8.2, AC-8.5
  - **Files**: scripts/seed-budgets.ts (new) and scripts/seed.ts, scripts/seed.test.ts, tests/integration/seed.test.ts, tests/integration/finance-access.test.ts, tests/e2e/production/{money,today,notifications}.spec.ts, docs/product/finance.md and docs/architecture/architecture.md (change-log lines if anything differs from the plan), README.md (the seed's new data, if it lists it)
  - **Acceptance criteria**:
    - The seed of research R12 for House A: budgets (Supermarket past 80% this month, Food out over 100%, Bills with an estimate, Food out changed from ₪800 to ₪1,000 three months ago, one hidden category with a budget), a yearly and an every-2-months bill due in the next 3 months, 14 months of expenses and income, two stores with trips, two active tags and an archived one, a February expense refunded in April. Amounts and names only; House B stays empty.
    - Every finance function added by this spec refuses a caller outside the house, checked in the app (`requireMember`) and by row level security.
    - The production-mode release gate covers every item of AC-8.5 in one place.
  - **Tests**:
    - Integration "009 AC-8.1 no one outside the house can read or change its budgets or alerts sent, through any finance function".
    - "009 AC-8.2 every dashboard, category, year and tag figure comes from the caller's house only".
    - Production e2e "009 AC-8.5 with dashboard off there's no dashboard, category page, year view, tag chart, Budgets, budget alert setting or Today section".
    - seed.test.ts: the seed runs twice without duplicates and House B stays empty.
    - As built: the seed uses the shopping seed's stores (Shufersal and Rami Levy already have trips last month and this month) for the history's supermarket shops, and "Greece 2026" is the money seed's active tag, so it adds "Home office" (active) and "Birthday 2025" (archived). Food out goes over this month through a "Family dinner" of ₪1,050.00, so House A's totals for this month are higher than those written in seed-money.ts (README says so); the spec 003 tests seed money alone into their own houses, so they don't change. The hidden category is Subscriptions. The history's income is two one-off "Salary" entries a month. The production-mode test for AC-8.5 is in tests/e2e/production/money.spec.ts; the earlier per-task tests stay. No change to finance.md: nothing differs from the plan at the product level; architecture.md has the change-log line.
  - **How to test manually**:
    1. `npm run db:reset && npm run seed`, then `npm run dev`: as House A, Money shows the seeded budgets (Food out over, Supermarket in the warning tone) and a full trend.
    2. Sign in as House B: Money shows an empty dashboard, Budgets has no budgets, and none of House A's alerts are in the list.
    3. `npm run test:e2e -- production`: passes.

---

## Phase 14: Release

- [x] T019 Release the dashboard: run the quickstart and write specs/009-finance-dashboard/release-notes.md
  - **Built without measuring** (product owner, 2026-12-18): `npm run measure:speed` was not run; the owner checks the dashboard's speed by using it on the preview. The notes say so in place of the times.
  - **Blocked by**: T018
  - **Covers**: none. This task checks SC-001–SC-009 on a preview and, after the owner turns the switch on, on production.
  - **Files**: specs/009-finance-dashboard/release-notes.md (new), specs/009-finance-dashboard/tasks.md
  - **Acceptance criteria**:
    - **Claude's checks:** `npm run check:ac` reports every criterion of spec 009 covered; `npm run measure:speed` on a preview gives the dashboard's times (SC-002, under 1 second 9 times out of 10), written in the notes.
    - **The notes** say what's new in plain language, what the owner turns on (`dashboard`; `notifications` already on for alerts), and what T020 removes afterwards.
  - **Tests**: none new; the full suite passes.
  - **How to test manually**:
    1. Run [quickstart.md](quickstart.md), scenarios 1–6, on the preview link, in Hebrew and English, at phone size and laptop width.
    2. Read the release notes.
    3. After merging: turn on `dashboard` in production (release-switches runbook) and open Money there (no checkbox; after merge).

- [x] T020 Remove spec 003's old month summary once `dashboard` is on in production
  - **Built before the switch** (product owner, 2026-12-19): built after T019 merged so the owner can test it in its pull request; it's merged only after `dashboard` is on in production, since merging it shows the dashboard on `/money` wherever `finance` is on.
  - **As built**: `/money` reads `getDashboard` every time; the Year and "Over time" links still follow `dashboard`. tests/e2e/money-summary.spec.ts stays (it already ran on the dashboard and keeps spec 003's AC-2.x covered); only its comment changed. tests/e2e/production/money.spec.ts is unchanged: production-mode tests keep `finance` off, so `/money` is "page not found" there either way. The code check that Money shows the old summary while `dashboard` is off became "always the dashboard" in release-gate.test.ts.
  - **Blocked by**: T019 merged and `dashboard` turned on in production by the owner (before merging)
  - **Covers**: none (research R11)
  - **Files**: src/app/(app)/(shell)/money/page.tsx and MoneyScreen.tsx (the switch's other branch), the old summary components no longer used, tests/e2e/money-summary.spec.ts (its checks already live in money-dashboard.spec.ts; remove or fold in), tests/e2e/production/money.spec.ts (the "dashboard off" checks become "dashboard on"), docs/architecture/architecture.md (change-log line)
  - **Acceptance criteria**:
    - `/money` always draws the dashboard where `finance` is released; no code path shows the old summary.
    - The `dashboard` switch row stays (switches are never deleted), and the other `dashboard` checks stay.
    - Every `003 AC-2.x` month-summary criterion still has a test, now against the dashboard.
  - **Tests**: `npm run check:ac` still reports every spec 003 criterion covered; the full suite passes.
  - **How to test manually** (preview link): Money shows the dashboard as before this change, in Hebrew and English.

---

## Dependencies and execution order

| Task | Blocked by |
| --- | --- |
| T001 tables, rules, switch | — |
| T002 budget rules | — |
| T003 `monthTotals` | — |
| T004 dashboard query | T001, T002, T003 |
| T005 budget commands (US1) | T001, T002 |
| T006 Budgets screen (US1) | T005 |
| T007 `budget_alert` type (US2) | T001 |
| T008 `checkBudgetAlerts` (US2) | T005, T007 |
| T009 ProgressBar, ShareBar, ChartTable | — |
| T010 PieChart, TrendChart, ComparisonBars | T009 |
| T011 the dashboard (US3–US4) | T004, T006, T010 |
| T012 stores, tags, upcoming (US5–US6) | T011 |
| T013 Today (US7) | T004, T006 |
| T014 compared with (US9) | T011 |
| T015 a category's page (US10) | T011 |
| T016 tag charts (US11) | T010 |
| T017 the year (US12) | T011, T015 |
| T018 seed, access sweep, switch (US8) | T008, T012–T017 |
| T019 release | T018 |
| T020 remove the old summary | T019; `dashboard` on in production |

- Phase 2 must be merged before any budget or dashboard screen.
- Migrations: T001 is 0031 and T007 is 0032; if another migration merges first, take the next free numbers (one already applied is never run again).
- T011 depends on T006 only so the "No budgets set" link has somewhere to go.

## Parallel opportunities

- **Any time:** T002, T003 and T009 touch different files and need nothing.
- **After Phase 2:** budgets and alerts (T005–T008) and the charts (T009–T010) don't depend on each other.
- **After T011:** T012, T014 and T015 are separate parts and pages; T013 (Today) and T016 (tag charts) don't need the dashboard at all.

## Implementation strategy

- **MVP (US1 + US2):** T001–T008. Budgets and their alerts work, with nothing drawn yet.
- **Then the dashboard (US3–US6):** T009–T012, the point of the spec.
- **Then Today and the added charts (US7, US9–US12),** the access sweep (US8) and the release.
- Nothing is visible in production until you turn on `dashboard`, so every merge is safe.
- **Batches:** about 40 manual checks per batch. A natural split is T001–T006, T007–T010, T011–T014, T015–T018; T019 and T020 go alone.
