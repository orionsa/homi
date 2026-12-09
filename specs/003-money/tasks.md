---
description: "Tasks for spec 003 — Money"
---

# Tasks: Money

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/routes.md](contracts/routes.md), [contracts/finance-module.md](contracts/finance-module.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution IV). Every acceptance criterion of this spec appears in the name of at least one automated test, with the spec number first: `"003 AC-5.2 a refund over what's left is refused"` (decision #54). `npm run check:ac` requires a criterion's test once a ticked task lists it under **Covers**, and every criterion once all tasks are ticked. No manual-only exceptions are expected.

**Organization**: one task = one pull request on branch `003-money/<task-id>`. Phases follow the plan's build order: helpers, database, arithmetic and components first (no screens, safe in production without the switch), then the user stories in priority order. Most stories are split into a module task (functions and integration tests) and a screens task, so each pull request stays reviewable. User Story 9 (only the house's adults see its money) is built into every task and checked across everything in T025.

**"(… part)" in Covers**: the task builds and tests that part of the criterion; a later task finishes it. The test it adds already carries the criterion's id.

**Release switch**: every new screen calls `requireReleased("finance")` (or checks `isReleased("finance")` for links, cards and checklist steps on `/`) from T009 on (FR-029). Locally and on previews it's always on.

**Extra checks on every money pull request** (plan, "Extra checks"): before asking the product owner to test, an independent review agent reads the diff and a browser click-through runs the task's manual steps on the preview. The pull request says what each found. Whatever the owner still catches afterwards is noted in the pull request, as evidence for the next feature's workflow.

**How to read a task**: the checklist line says what and where; the indented block says what must be merged first (**Blocked by**), which acceptance criteria it covers, the files, its own acceptance criteria, its tests, and the steps you run before ticking the pull request's checklist.

---

## Phase 1: Setup

**Purpose**: the two helpers every amount and every month goes through.

- [x] T001 Add the money and month helpers in src/lib/money.ts and src/lib/months.ts
  - **Blocked by**: none (ships with this tasks.md)
  - **Covers**: AC-1.3 (parsing part)
  - **Files**: src/lib/money.ts (+ money.test.ts), src/lib/months.ts (+ months.test.ts), eslint.config.mjs (no `getMonth`, `getDate`, `getFullYear`, `getDay` or their UTC forms in `src/modules/finance/`), messages/he.json, messages/en.json (amount error messages), docs/architecture/architecture.md (change log: the two helpers), README.md only if a command changes (none expected)
  - **Acceptance criteria**:
    - `parseShekels(text)` reads the digits as text (research R1): whole shekels with or without thousands commas, then a dot or a comma and at most two decimal digits; returns agorot as an integer, never through a float. `"42.5"` → 4250, `"1,250.5"` → 125050, `"1250,50"` → 125050, `"9999999.99"` → 999999999.
    - It refuses, each with its own translatable error key: empty, zero, a minus sign, letters, three or more decimals, more than ₪9,999,999.99 (`data-model.md` "Typed amount": 1–999,999,999 agorot).
    - `toAgorot(value)` accepts a safe integer (also the `string` and `bigint` forms the database driver returns) and refuses anything else.
    - `months.ts` (research R4): a month is `"YYYY-MM"`; `todayIn(timeZone, now?)` gives the date in that zone; `monthOf(date)`, `addMonths(month, n)`, `lastDayOf(month)`, `monthsBetween(from, to)`, `firstDayOf(month)` (the database's `date` form), all pure and without a time zone except `todayIn`.
    - Lint refuses the risky date methods in the finance module (the module folder doesn't exist yet; the rule is tested with a fixture).
  - **Tests**: unit "003 AC-1.3 parseShekels accepts up to two decimals and refuses everything else" (a table of accepted and refused inputs, including the limit and one agora above it); `toAgorot` refuses floats, `NaN`, unsafe integers; `todayIn` at 23:59 and 00:00 Israel time on a month's last day, across both 2027 daylight-saving changes, and on 29 February 2028; `addMonths` across years; `lastDayOf` for every month of a leap and a common year.
  - **How to test manually**: `npm run test:unit`: passes. `npm run lint`: passes.

---

## Phase 2: Foundational (database, module, arithmetic, components)

**Purpose**: the tables and their rules, the module's first functions, the rules every number follows, and the components the screens are built from. No screens; nothing visible in production.

**Independent test**: `npm run test:db && npm run test:integration && npm run test:unit` pass, including the new `003 AC-…` tests.

- [x] T002 Add the finance schema, its rules and the `finance` switch in supabase/migrations/0012_finance.sql
  - **Blocked by**: T001
  - **Covers**: AC-7.1 (database part), AC-9.1 (database part), AC-9.2 (database part)
  - **Files**: supabase/migrations/0012_finance.sql, supabase/tests/finance.test.sql, src/lib/db/types.ts (regenerated with `npm run db:types`), src/lib/release.ts (`FEATURES` gains `finance`) and its test, scripts/seed.ts (default categories for both test houses through `finance.add_default_categories`) and tests/integration/seed.test.ts, tests/integration/isolation.test.ts (every finance table), tests/integration/fixtures.ts (clean-up of finance rows; `financeRowsIn`, one row in every finance table; `removedMemberWithLogin`), docs/architecture/architecture.md (change log), docs/architecture/data-model.md (finance section and change log, if anything differs from what PR #71 wrote), docs/architecture/decisions.md only if a choice differs from #58–#61
  - **Acceptance criteria**:
    - Schema `finance` with the 14 tables of [data-model.md](data-model.md), each through `platform.enable_household_table`, each with `unique (house_id, id)`.
    - Field rules exactly as in data-model.md, including: `categories.default_key`, `categories.name`, `categories.emoji`, `categories.color`; `stores.name`; `tags.name`; `expenses.amount`, `expenses.payment_method`, `expenses.description`, `expenses.source`, `expenses.source_id`, `expenses.covers_from`, `expenses.covers_months`; `expense_months.month`, `expense_months.amount`, `expense_months.refunded`; `refunds.amount`, `refunds.description`; `recurring_expenses.name`, `recurring_expenses.frequency`, `recurring_expenses.counting`, `recurring_expenses.spread_side`, `recurring_expenses.ends_on`, `recurring_expenses.resumes_on`; `recurring_expense_versions.effective_from`, `recurring_expense_versions.amount`; `recurring_periods.due_month`, `recurring_periods.status`, `recurring_periods.expense_id`, `recurring_periods.payment_method`; `incomes.name`, `incomes.ends_month`; `income_versions.effective_month`, `income_versions.amount`; `income_entries.source`, `income_entries.income_id`, `income_entries.month`, `income_entries.amount`, `income_entries.description`.
    - Composite foreign keys on `(house_id, id)` for every reference to another house row, members included (research R12); `identity.members` gains `unique (house_id, id)`.
    - The unique indexes: names ignoring case among rows not deleted (categories, stores, tags); `default_key` per house; `(recurring_expense_id, due_month)` and `(income_id, month)` **deleted rows included**; `recurring_periods.expense_id`; `(expense_id, month)`, `(expense_id, tag_id)`, `(expense_id, member_id)` among rows not deleted. The four indexes for the screens' queries (data-model.md, Indexes).
    - The deferred constraint trigger `finance.check_expense_months` (research R3) on `expenses`, `expense_months` and `refunds`.
    - `finance.add_default_categories(house)` (not security definer) with the 14 keys in finance.md's order, each with an emoji and a colour; the migration runs it for every existing house.
    - `identity.setup_steps.step` accepts `money`; `platform.release_switches` row `finance`, off.
    - The `finance` schema stays off Supabase's REST API (decision #34).
  - **Tests**: pgTAP (supabase/tests/finance.test.sql): each check constraint; each composite key refuses a row pointing into the other house, named "003 AC-9.1 …"; the commit-time check refuses months that don't add up, refunds over the amount and `refunded` over a month's amount, and accepts a correct expense; unique names ignoring case; a period's due month can't be used twice even after a soft delete; existing houses got the 14 categories, "003 AC-7.1 every house has the default categories in order". Integration "003 AC-9.1 a member of House A can't read or change House B's money" and "003 AC-9.2 a newcomer and a removed member see no money" over every finance table (read, insert, update, soft delete). The convention test passes for every new table.
  - **How to test manually**: `npm run db:reset && npm run test:db`: passes. Supabase Studio (local): `finance.categories` has 14 rows per test house; the switch `finance` is off.

- [x] T003 Start the finance module with categories and the new-house call in src/modules/finance/
  - **Blocked by**: T002
  - **Covers**: AC-7.1
  - **Files**: src/modules/finance/{index.ts,errors.ts (+ test),schemas.ts (+ test),current.ts (`requireMember`: the caller's house, or `not-allowed`)}, commands/setUpHouseMoney.ts, queries/listCategories.ts, src/app/new-house/actions.ts (`finance.setUpHouseMoney` right after `identity.createHouse`, same transaction), messages/he.json, messages/en.json (the 14 default category names; the `FinanceError` messages), tests/integration/finance-categories.test.ts, tests/integration/fixtures.ts, docs/architecture/architecture.md (module structure: finance's first code, change log)
  - **Acceptance criteria**:
    - `FinanceError` with the codes of [contracts/finance-module.md](contracts/finance-module.md), each with a translated message.
    - `schemas.ts` holds the shared Zod pieces: amount (through `parseShekels` for typed text, or agorot), month, date, id, payment method, and the name rules (trimmed, inner spaces collapsed; lengths per `data-model.md` `categories.name`, `stores.name`, `tags.name`).
    - `listCategories(tx, { includeHidden })` returns the house's categories in order, each with its display name: `name` when set, otherwise the translation key of `default_key`.
    - A house created through the app gets the default categories in the same transaction; calling `setUpHouseMoney` twice adds nothing.
    - Every function takes the house from `identity.getCurrentMember(tx)` and refuses with `not-allowed` when there's no active member.
  - **Tests**: integration "003 AC-7.1 a new house gets the 14 default categories in order, translated", `setUpHouseMoney` twice adds nothing, a newcomer gets `not-allowed`; unit for the schemas (name normalising, limits) and for error codes.
  - **How to test manually**: `npm run test:integration`: passes. Read the 14 Hebrew category names in messages/he.json: they're the words you'd use.

- [x] T004 [P] Add the splitting, refund and month-summary rules in src/modules/finance/arithmetic/
  - **Blocked by**: T001
  - **Covers**: AC-3.4 (splitting part), AC-5.3 (rule part), AC-2.4 (rule part), AC-2.5 (rule part)
  - **Files**: src/modules/finance/arithmetic/{splitOverMonths,refundShares,summarizeMonth}.ts (+ a test file each), src/modules/finance/index.ts (exports)
  - **Acceptance criteria**:
    - `splitOverMonths(amount, months)`: research R2.
    - `refundShares(monthAmounts, refunded)`: research R3, including the worked example (₪3.00 over 3 months, ₪2.00 refunded → ₪0.67, ₪0.67, ₪0.66).
    - `summarizeMonth({ real, billParts, income, categoryOrder })`: research R14: income, expenses, what's left (negative kept), the estimated and expected part, "includes estimates", categories largest first with ties in the house's order, must and nice-to-have.
    - Each file starts with its rule in plain language and a worked example; the pull request repeats them for the product owner to check without reading code.
  - **Tests**: unit "003 AC-3.4 splitOverMonths: every amount from 1 to 10,000 agorot over 1–12 months adds up, leftover in the first month" (plus the maximum amount); "003 AC-5.3 refundShares: every refund total over small amounts and 1–12 months adds up and never passes a month's amount" (exhaustive); "003 AC-2.4 categories add up to the expenses, largest first, ties in order" and "003 AC-2.5 must and nice-to-have add up to the expenses" (tables of cases, including estimates and a negative "what's left").
  - **How to test manually**: `npm run test:unit`: passes. Read the worked examples in the pull request: they are the rules your money follows.

- [x] T005 Add the bill-periods rule in src/modules/finance/arithmetic/billPeriods.ts
  - **Blocked by**: T004
  - **Covers**: AC-3.2 (rule part), AC-3.4 (months part), AC-3.5 (rule part), AC-3.6 (rule part), AC-3.9 (rule part), AC-3.10 (rule part)
  - **Files**: src/modules/finance/arithmetic/billPeriods.ts (+ billPeriods.test.ts), src/modules/finance/index.ts
  - **Acceptance criteria**:
    - `billPeriods(bill, versions, storedPeriods, upTo, today)` does everything in research R5 and R7: due months every 1, 2 or 12 months from the first payment date; the due date (the 29th–31st become the month's last day); the months each period covers (paid month, spread "before", spread "from the payment month"); the version that applies; "just this one" changes; skipped and confirmed periods; the end date (`recurring_expenses.ends_on`) and `recurring_expenses.resumes_on`; each period's per-month parts (through `splitOverMonths`), marked expected (fixed) or estimate (variable), counted only in months that have begun; no estimate in a month a confirmed period of the same bill already covers; waiting from the due date on.
    - The file starts with the rule in plain language and the spec's examples (electricity every 2 months, ₪840 → ₪420 a month; the 31st in February).
  - **Tests**: unit "003 AC-3.2 a payment on the 31st falls on each month's last day", "003 AC-3.4 a spread bill covers the months before or from its payment month", "003 AC-3.5 a variable bill's unpaid months are estimates of its current amount", "003 AC-3.6 a period waits from its due date until confirmed, however long", "003 AC-3.9 no period after the end date", "003 AC-3.10 a restored bill starts again from its restore month"; table tests for every frequency × counting × spread side, past first dates, versions changing mid-way, a skipped period, a confirmed period covering different months.
  - **How to test manually**: `npm run test:unit`: passes. Read the examples in the pull request.

- [x] T006 [P] Add AmountInput, CategoryPicker, SegmentedControl and MonthSwitcher to src/ui/components/
  - **Blocked by**: T001
  - **Covers**: none (components for the screens in later tasks)
  - **Files**: src/ui/components/{AmountInput,CategoryPicker,SegmentedControl,MonthSwitcher}.tsx (tests in src/ui/components/MoneyInputs.test.tsx), src/ui/index.ts, src/app/dev/ui/sections/MoneySection.tsx (gallery), messages/he.json, messages/en.json, tests/e2e/gallery.spec.ts, tests/e2e/money-components.spec.ts, docs/architecture/ui-components.md (components table, change log)
  - **As built**: also `formatMonth` in src/lib/format.ts (the month's name), `amountForTyping` in src/lib/money.ts (an amount back in a field for editing), Input's `dir="ltr"` and `autoFocus`, and the shared `money` messages namespace. The gallery's MonthSwitcher reads `month=` from its address. tests/e2e/components.spec.ts now finds the Input section's amount field inside that section, since the money components have amount fields too.
  - **Acceptance criteria** (research R15):
    - **AmountInput:** `inputmode="decimal"`, a ₪ sign at the start, the number in its own direction (so it reads the same in Hebrew), errors from `parseShekels` shown under it; can take focus on open.
    - **CategoryPicker:** a grid of emoji and name as a radio group, hidden categories left out by the caller.
    - **SegmentedControl:** two or three choices as a radio group (must / nice-to-have; just this one / from now on).
    - **MonthSwitcher:** previous, the month's name in the person's language, next; links, so the month is in the address.
    - All keyboard-operable with 44 × 44 point tap areas, mirrored right-to-left, in the gallery in every state, passing the axe check.
  - **Tests**: unit per component; e2e: typing `42.5` and `1,250.50` shows no error, `1.234` shows the message; arrow keys in the category grid; the gallery's existing size and axe checks over the new entries.
  - **How to test manually**: preview `/dev/ui?lang=he` and `?lang=en&theme=dark`: the four components look right and mirror correctly. On a phone, tap the amount field: the keypad has a decimal point.

- [x] T007 Add Combobox, MoneyRow and SummaryTiles to src/ui/components/
  - **Blocked by**: T006
  - **Covers**: none (components for the screens in later tasks)
  - **Files**: src/ui/components/{Combobox,MoneyRow,SummaryTiles}.tsx (tests in src/ui/components/MoneyDisplay.test.tsx), src/ui/components/Chip.tsx (tones for estimate, expected, nice-to-have, refunded, former member, if missing), src/ui/index.ts, src/app/dev/ui/sections/MoneySection.tsx, messages/*.json, tests/e2e/money-components.spec.ts, tests/e2e/gallery.spec.ts, docs/architecture/ui-components.md
  - **As built**: Chip gains two tones, `estimate` (dashed) and `info` (expected); refunded uses `success`, nice-to-have and former member `neutral` (docs/architecture/ui-components.md).
  - **Acceptance criteria**:
    - **Combobox:** suggests from a list as you type; "Create …" for a new name; picking several (tags) or one (store); keyboard and screen-reader operable (`role="combobox"`, listbox).
    - **MoneyRow:** amount with `formatMoney`, a label, the payer's avatar, status chips; a link.
    - **SummaryTiles:** income, expenses, what's left (minus sign kept), and a line for the estimated or expected part.
    - Same accessibility, mirroring and gallery rules as T006.
  - **Tests**: unit per component (a negative "what's left" keeps its sign; chips have accessible names); e2e: typing in the combobox suggests and creates.
  - **How to test manually**: preview `/dev/ui?lang=he`: the three components and the new chip tones look right in light and dark.

**Checkpoint**: the database, the rules and the components are ready; nothing visible yet.

---

## Phase 3: User Story 1 — Add an expense in seconds, and see the month's expenses (P1) 🎯 MVP

**Goal**: an adult adds, edits, deletes and restores expenses, and sees each month's list.

**Independent test**: quickstart Scenario 1.

- [x] T008 [US1] Add expenses to the finance module
  - **Blocked by**: T003, T004
  - **Covers**: AC-1.2 (module part), AC-1.3, AC-1.6 (module part), AC-1.7 (module part), AC-9.3 (expenses part)
  - **Files**: src/modules/finance/commands/{createExpense,updateExpense,deleteExpense,restoreExpense}.ts, queries/{getExpense,listMonthExpenses,listDeleted}.ts, src/modules/finance/expense-months.ts (writes an expense's month rows from `splitOverMonths` and `refundShares`, the one place that does), schemas.ts, index.ts, tests/integration/finance-expenses.test.ts
  - **As built**: also src/modules/finance/members.ts (payer and "for whom" checks, through `identity.listMembers`) and commands/{category-check,for-whom,load-expense}.ts (shared steps; `lockExpense` locks the expense's row). `updateExpense` already refuses `below-refunds`, since it recounts refund shares. tests/integration/fixtures.ts gains `moneyHouse` (a house with the default categories) and `kidIn`.
  - **Acceptance criteria**:
    - As in [contracts/finance-module.md](contracts/finance-module.md) for these names, with Zod checks for `data-model.md` `expenses.amount`, `expenses.description`, `expenses.payment_method`, and a payer and "for whom" who are active members (`invalid-member`).
    - Defaults: must, today in the house's time zone (`todayIn`), the caller as payer, no payment method, source `manual`.
    - Every change rewrites the expense's month rows in the same transaction; moving the date moves its month.
    - `listMonthExpenses` returns the month's expenses newest date first, optionally one category, with payer labels from `identity.getMemberLabels`. `listDeleted` returns deleted expenses with who and when (other kinds are added by their tasks).
    - "For whom" is stored and returned, and never used in a total (FR-005).
  - **Tests**: integration "003 AC-1.2 an expense saved with amount and category gets today, the caller, must and manual", "003 AC-1.3 amounts are stored and added exactly to the agora" (₪0.01, the maximum, three expenses summing exactly), "003 AC-1.6 changing the date moves the expense to its new month", "003 AC-1.7 a deleted expense leaves the month and comes back unchanged", "003 AC-9.3 an adult and an admin can do every expense action"; a payer from another house or a kid as payer is refused.
  - **How to test manually**: `npm run test:integration`: passes.

- [x] T009 [US1] Build quick add, the month's list, the expense page and "Deleted" in src/app/(app)/money/
  - **Blocked by**: T006, T007, T008
  - **Covers**: AC-1.1, AC-1.2, AC-1.4 (date, payer, method, description and for-whom part), AC-1.5, AC-1.6, AC-1.7, AC-1.9 (manual part), AC-9.5 (screens part)
  - **Files**: src/app/(app)/money/page.tsx (the month: MonthSwitcher, the list, the category filter; the summary arrives in T010), src/app/(app)/money/expenses/new/ (page, form, action), src/app/(app)/money/expenses/[id]/ (page, form, actions), src/app/(app)/money/settings/page.tsx, src/app/(app)/money/settings/deleted/ (page, action), src/app/(app)/money/revalidate.ts (the money pages to refresh after a change), src/app/(app)/page.tsx ("Money" link and "+ Expense", only when released), messages/*.json, tests/e2e/money-expenses.spec.ts, tests/e2e/fixtures.ts (a house with a few expenses, removed afterwards), src/app/(app)/money/*.test.ts (pages and actions answer "page not found" with the switch off in production)
  - **As built**: `src/app/(app)/money/money-server.ts` holds `moneyPage()`, `moneyAction()`, `revalidateMoney()`, `moneyErrorOf()` and `categoryNamer()` (instead of a separate revalidate.ts); `release-gate.test.ts` checks every money page and action goes through them. The expense form is one component for adding and editing (`expenses/ExpenseForm.tsx`); the category filter is `&category=<id>` in the address. New in `@/ui`: `Select` (paid by, payment method; in the gallery) and Button's `expanded`/`controls`; `formatDay` in src/lib/format.ts. tests/e2e/fixtures.ts gains `addDefaultCategories` and `addExpenseTo`; tests/e2e/helpers.ts gains `hydrated`.
  - **Acceptance criteria**:
    - Routes `/money`, `/money/expenses/new`, `/money/expenses/[id]`, `/money/settings`, `/money/settings/deleted` as in [contracts/routes.md](contracts/routes.md).
    - Quick add as in research R13: amount focused with the decimal keypad, the category grid, must selected, Save; "More details" on the same page without losing what was typed; back to where you came from (`?back=`, same-site only) with a toast.
    - Delete shows a toast with "Undo" that restores; "Deleted" lists and restores.
    - Each expense shows "Added by hand" (AC-1.9); the bill link comes in T012.
    - Tags and store in "More details" come in T021 and T023.
  - **Tests**: e2e on both phone profiles, Hebrew and English: "003 AC-1.1 quick add opens with the amount focused and must selected", "003 AC-1.2 a quick-added expense shows at once in the month", "003 AC-1.4 more details sets date, payer, method, description and for whom", "003 AC-1.5 the month lists expenses newest first and filters by category", "003 AC-1.6 another member sees the change", "003 AC-1.7 undo and Deleted restore an expense", "003 AC-1.9 an expense says it was added by hand"; unit "003 AC-9.5 money pages answer page not found when finance is off in production".
  - **How to test manually**: quickstart Scenario 1, steps 1–6. Time step 1 on your phone (SC-001: under 5 seconds).

**Checkpoint**: expenses work end to end on the preview (MVP).

---

## Phase 4: User Story 2 — See the month's totals (P1)

**Goal**: the month at a glance, to the agora.

**Independent test**: quickstart Scenario 2.

- [x] T010 [US2] Show the month summary and seed House A's month of money in src/modules/finance/queries/getMonthSummary.ts and src/app/(app)/money/
  - **Blocked by**: T005, T009
  - **Covers**: AC-2.1, AC-2.2, AC-2.3, AC-2.4, AC-2.5, AC-1.5 (estimate and expected marks part)
  - **Files**: src/modules/finance/queries/{getMonthSummary,loadBillParts}.ts (the house's bills, versions and stored periods into `billPeriods`; shared with the bills tasks), queries/listMonthExpenses.ts (unpaid bill parts listed, marked), index.ts, src/app/(app)/money/page.tsx (SummaryTiles, must vs. nice-to-have, "By category" filtering the list), scripts/seed.ts (House A's month of money, research R16, with the hand-worked totals written in a comment), tests/integration/seed.test.ts, tests/integration/finance-summary.test.ts, tests/e2e/money-summary.spec.ts, messages/*.json, README.md (test data: House A's money)
  - **As built**: the bills are read by queries/loadBills.ts (`loadBills`, `periodsOf`, `billPartsIn`; shared with the bills tasks) instead of loadBillParts.ts. The seeded month is in scripts/seed-money.ts (`seedMoney(tx, house, members, today)`, ids fixed per house), called by scripts/seed.ts for House A; the integration test seeds a house of its own with it and checks the hand-worked totals, and the e2e tests do the same (`seedMoneyIn` in tests/e2e/fixtures.ts). The month's list gains bill rows (`kind: "bill"`); "By category" is the category filter (the list says which category it shows, with "All"). Measured locally: the money screen on the seeded month loads in about 170 ms (the plan's goal is a second).
  - **Acceptance criteria**:
    - `getMonthSummary(tx, month)` as in the contract: real amounts summed in SQL from `expense_months` (`amount − refunded`) of expenses not deleted, income entries of the month, bill parts from `billPeriods`, put together by `summarizeMonth`.
    - The seed writes rows directly in the same shape the module writes (month rows and refund shares that pass the commit-time check), all amounts made up; running the seed twice gives the same data.
    - The money screen shows income, expenses, what's left, the estimated or expected part, "includes estimates", must and nice-to-have, and "By category".
  - **Tests**: integration "003 AC-2.1 income, expenses and what's left to the agora", "003 AC-2.2 a month counts final costs, spread parts and unpaid bills", "003 AC-2.3 a month with estimates says how much and is marked", "003 AC-2.4 by category adds up to the expenses", "003 AC-2.5 must and nice-to-have add up to the expenses"; "SC-002 the seeded months' totals equal the hand-worked numbers" (expected numbers written in the test, not computed); e2e "003 AC-1.5 unpaid bills are listed with their mark", "003 AC-2.4 tapping a category filters the list". Measure the money screen on the seeded month against the plan's one-second goal and note it in the pull request.
  - **How to test manually**: quickstart Scenario 2.

---

## Phase 5: User Story 3 — Recurring bills, with estimates for variable ones (P1)

**Goal**: bills set up once, counted as expected or estimated, confirmed by an adult.

**Independent test**: quickstart Scenario 3.

- [x] T011 [US3] Add setting up, listing and confirming bills to the finance module
  - **Blocked by**: T010
  - **Covers**: AC-3.1 (module part), AC-3.2, AC-3.3 (module part), AC-3.5, AC-3.6 (module part), AC-3.7 (module part), AC-3.11 (module part)
  - **Files**: src/modules/finance/commands/{createBill,confirmBillPeriod}.ts, queries/{listBills,getBill,getBillPeriod,listWaitingBills}.ts, schemas.ts, index.ts, tests/integration/finance-bills.test.ts, tests/integration/finance-confirm-race.test.ts
  - **As built**: shared steps in commands/bill-versions.ts (`setBillVersionFrom`, used for "from now on" later) and queries/billSummary.ts (a bill as lists show it). A fixed bill counted in the month paid counts in its expense's own month (its date); spread bills and every variable bill count in the months the payment covers. `getExpense` gains `bill` (the bill and due month an expense came from).
  - **Acceptance criteria**:
    - As in the contract, with Zod checks for `data-model.md` `recurring_expenses.name`, `recurring_expenses.frequency`, `recurring_expenses.counting`, `recurring_expenses.spread_side` (set exactly for spread), `recurring_expenses.ends_on`, `recurring_expense_versions.amount`; defaults by frequency (AC-3.1).
    - `confirmBillPeriod` as in research R6: locks the bill, creates the expense once (source `recurring`, `source_id` the period, its months through `splitOverMonths`), returns `alreadyPaid` the second time. For a variable bill, the months covered are changeable, and the bill's amount from the next period follows the real bill (research R7), recorded as the adult's change.
    - A month that isn't a due month of the bill is `not-found`.
  - **Tests**: integration "003 AC-3.1 a bill is saved with its fields and frequency defaults", "003 AC-3.2 a fixed bill counts as expected from the 1st", "003 AC-3.3 Paid creates one expense from the bill", "003 AC-3.5 a variable bill shows estimates until entered", "003 AC-3.6 waiting bills are listed from their due date", "003 AC-3.7 entering ₪900 makes January and February ₪450 and the next estimate ₪450", "003 AC-3.11 the bills list shows amount, frequency, next date and kind"; "SC-004 two confirmations at once make one expense" (two connections).
  - **How to test manually**: `npm run test:integration`: passes.

- [x] T012 [US3] Build the bills screens and the "Bills waiting for you" card in src/app/(app)/money/bills/
  - **Blocked by**: T011
  - **Covers**: AC-3.1, AC-3.3, AC-3.4, AC-3.6, AC-3.7, AC-3.11, AC-1.9
  - **Files**: src/app/(app)/money/bills/ (list, new, [id] view, [id]/[month] with "Paid" and "Enter amount"), src/app/(app)/money/page.tsx and src/app/(app)/page.tsx (the waiting card, through `ChecklistCard`, only when released and not empty), src/app/(app)/money/expenses/[id]/page.tsx (link to the bill), messages/*.json, tests/e2e/money-bills.spec.ts
  - **As built**: the waiting card is its own component (money/bills/WaitingBills.tsx, with a one-tap `PaidButton` for fixed bills) rather than ChecklistCard, since "Paid" happens on the card. "Paid" and "Enter amount" call their action from the form's own submit handler, so the message and the move away still happen after the confirmed payment's form leaves the page. tests/e2e/fixtures.ts gains `addBillTo`; tests/e2e/money-dates.ts holds the tests' month arithmetic.
  - **Acceptance criteria**:
    - Routes `/money/bills`, `/money/bills/new`, `/money/bills/[id]`, `/money/bills/[id]/[YYYY-MM]` as in [contracts/routes.md](contracts/routes.md), without "just this one", skip, stop, delete and past periods (T014).
    - The new-bill form shows a spread bill's per-month amount as you type ("₪840 every 2 months = ₪420 a month") and changes the counting default when the frequency changes.
  - **Tests**: e2e "003 AC-3.1 setting up a bill with frequency defaults", "003 AC-3.3 Paid from the waiting card", "003 AC-3.4 a spread bill's months add up to the bill", "003 AC-3.6 the waiting card on home and money", "003 AC-3.7 enter amount replaces the estimates", "003 AC-3.11 the bills list", "003 AC-1.9 an expense from a bill links to it".
  - **How to test manually**: quickstart Scenario 3, steps 1–4.

- [x] T013 [US3] Add "just this one", "from now on", skipping, stopping, deleting and past periods to the finance module
  - **Blocked by**: T011
  - **Covers**: AC-1.8 (module part), AC-3.8 (module part), AC-3.9, AC-3.10 (module part)
  - **Files**: src/modules/finance/commands/{updateBill,skipBillPeriod,restoreBillPeriod,confirmPastBillPeriods,deleteBill,restoreBill}.ts, commands/updateExpense.ts (`scope` for an expense from a bill), commands/{deleteExpense,restoreExpense}.ts (a bill's period back to waiting, or `paid-again`), queries/listDeleted.ts (bills and skipped periods), index.ts, tests/integration/finance-bill-changes.test.ts
  - **As built**: `updateBill`, `skipBillPeriod` and `restoreBillPeriod` share commands/updateBill.ts; `deleteBill` and `restoreBill` share commands/deleteBill.ts; commands/bill-expense.ts puts a payment back to waiting when its expense is deleted and confirms it again on restore (`paid-again` if paid meanwhile). `updateBill` needs a payment's month only for amount, category, must, payer or method; a name or end date ("stop") changes the bill itself. "Deleted" lists bills and skipped payments (kind `period`, id `<billId>/<YYYY-MM>`); its restore action knows both.
  - **Acceptance criteria**:
    - As in the contract and research R5, R7, R10, with `data-model.md` `recurring_periods.payment_method` (`none` for "no method this time").
    - "From now on" adds or updates a version from that due month; earlier periods never change. "Just this one" writes only the period's row.
    - Restoring a bill sets `resumes_on` to this month. Deleting a bill's expense puts its period back to waiting; restoring it is refused with `paid-again` if the period was paid again.
  - **Tests**: integration "003 AC-1.8 from now on on a bill's expense changes the bill from that period", "003 AC-3.8 just this one and from now on never change earlier periods", "003 AC-3.9 a stopped bill adds and estimates nothing after its end", "003 AC-3.10 a deleted bill disappears, keeps its expenses, and restores from this month"; skip and restore a period; "Mark them all as paid" confirms each past period with its own date; deleting and restoring a bill's expense.
  - **How to test manually**: `npm run test:integration`: passes.

- [x] T014 [US3] Build bill changes, skipping, stopping, deleting and past periods in src/app/(app)/money/bills/
  - **Blocked by**: T012, T013
  - **Covers**: AC-1.8, AC-3.8, AC-3.9, AC-3.10
  - **Files**: src/app/(app)/money/bills/[id]/ (change with SegmentedControl, stop, delete with "Undo"), src/app/(app)/money/bills/[id]/[month]/ (skip, "just this one"), src/app/(app)/money/bills/new/ (past first date: how many periods, "Mark them all as paid"), src/app/(app)/money/expenses/[id]/ (the scope question for an expense from a bill), src/app/(app)/money/settings/deleted/ (bills and skipped periods), messages/*.json, tests/e2e/money-bill-changes.spec.ts
  - **As built**: the bill's page has "Change the bill" (`ChangeBillForm`: which payment, "just this one" or "from now on"; only changed fields are sent, so an untouched former payer stays), "Stop the bill" (an end date) and "Delete bill" with "Undo"; a payment's page has "Skip this payment" and "Change just this payment". The new-bill form counts the payments a past first date adds and offers "Mark them all as paid" (confirmed in the same transaction). Forms that stay on the page after saving handle each result once (a `useRef` guard), so a refresh doesn't repeat the message.
  - **Acceptance criteria**: as in [contracts/routes.md](contracts/routes.md) for these routes; the scope question appears only when amount, category, must, payer or payment method change.
  - **Tests**: e2e "003 AC-1.8 editing a bill's expense asks just this one or from now on", "003 AC-3.8 from now on leaves this month alone", "003 AC-3.9 stopping a bill", "003 AC-3.10 deleting and restoring a bill"; a past first date offers "Mark them all as paid".
  - **How to test manually**: quickstart Scenario 3, steps 5–7.

---

## Phase 6: User Story 4 — Income (P2)

**Goal**: recurring and one-off income, added by the job, ended on removal.

**Independent test**: quickstart Scenario 4.

- [x] T015 [US4] Add income and the `finance-income` job to the finance module in supabase/migrations/0013_finance_income_job.sql
  - **Blocked by**: T010
  - **Covers**: AC-4.1 (module part), AC-4.2, AC-4.3 (module part), AC-4.4 (module part), AC-4.5 (module part), AC-4.6 (module part), AC-9.5 (job part)
  - **Files**: src/modules/finance/commands/{createRecurringIncome,updateRecurringIncome,deleteRecurringIncome,restoreRecurringIncome,addOneOffIncome,updateIncomeEntry,deleteIncomeEntry,restoreIncomeEntry,addDueIncome,addDueIncomeForAllHouses}.ts, queries/{listMonthIncome,listRecurringIncome,listDeleted}.ts, schemas.ts, index.ts, src/lib/jobs/registry.ts (`finance-income`), supabase/migrations/0013_finance_income_job.sql (`cron.schedule` at minute 5 every hour through `platform.call_job`), tests/integration/finance-income.test.ts, tests/integration/jobs.test.ts, docs/architecture/architecture.md (jobs table, change log)
  - **As built**: the commands are grouped in commands/income.ts (recurring income and `addDueIncomeForAllHouses`) and commands/incomeEntries.ts (one-off income and entries); the queries in queries/income.ts (also `getIncomeEntry`, `getRecurringIncome`); `addDueIncome` is src/modules/finance/income-due.ts. The job is src/lib/jobs/financeIncome.ts (`financeIncomeJob(homiEnv)`, so the production check can be tested). New in identity: `listActiveMemberIds(tx, houseId)` and `listHousesForJobs(tx)`. One-off income belongs to the caller unless another adult or the household is chosen. "Deleted" lists recurring income (`income`) and entries (`incomeEntry`).
  - **Acceptance criteria**:
    - As in the contract and research R8, with Zod checks for `data-model.md` `incomes.name`, `incomes.ends_month`, `income_versions.amount`, `income_entries.amount`, `income_entries.description`, and an owner who is an active adult or admin, or the household.
    - Creating or restoring recurring income adds its due entries at once. The job adds every missing entry for every house that isn't deleted, skips members who aren't active, never brings back a deleted entry, and in production adds nothing while `finance` is off. Its rows and audit entries have no member as actor.
  - **Tests**: integration "003 AC-4.1 recurring income is saved and this month's entry appears", "003 AC-4.2 the job adds each month once, also when run twice and after missed days" (SC-004), "003 AC-4.3 one-off income counts in its date's month", "003 AC-4.4 just this month and from now on", "003 AC-4.5 an entry can be edited, deleted and restored", "003 AC-4.6 stopping and deleting income behave like bills", "003 AC-9.5 the job adds nothing in production while finance is off".
  - **How to test manually**: `npm run test:integration`: passes. Locally, `npm run job -- finance-income` twice: the second run adds nothing.

- [x] T016 [US4] Build the income screens in src/app/(app)/money/income/
  - **Blocked by**: T015
  - **Covers**: AC-4.1, AC-4.3, AC-4.4, AC-4.5, AC-4.6
  - **Files**: src/app/(app)/money/income/ (month list, new, entries/[id], recurring/[id]), src/app/(app)/money/page.tsx (link to income), src/app/(app)/money/settings/deleted/ (income kinds), messages/*.json, tests/e2e/money-income.spec.ts
  - **As built**: shared pieces in money/income/income-server.ts (whose-choices with "the household", month choices) and money/UndoDelete.tsx (delete with "Undo", given the delete and restore actions; used by the income pages). An entry's "just this month / from now on" question shows only when its amount changes. Recurring income's amount changes from one month's entry; its own page changes its name, whose and end month.
  - **Acceptance criteria**: routes `/money/income`, `/money/income/new`, `/money/income/entries/[id]`, `/money/income/recurring/[id]` as in [contracts/routes.md](contracts/routes.md).
  - **Tests**: e2e "003 AC-4.1 setting up a contribution", "003 AC-4.3 adding a bonus", "003 AC-4.4 changing an entry just this month", "003 AC-4.5 the month's income list", "003 AC-4.6 stopping recurring income".
  - **How to test manually**: quickstart Scenario 4, steps 1–4.

- [x] T017 [US4] End income on removal and add the "Choose a new payer" card in src/app/(app)/members/actions.ts and src/app/(app)/profile/actions.ts
  - **Blocked by**: T014, T016
  - **Covers**: AC-4.7, AC-4.8
  - **Files**: src/modules/finance/commands/endIncomeOf.ts, queries/listBillsNeedingPayer.ts, index.ts, src/app/(app)/members/actions.ts and src/app/(app)/profile/actions.ts (`finance.endIncomeOf` before identity's call, same transaction; research R9), src/app/(app)/page.tsx and src/app/(app)/money/page.tsx (the card), src/app/(app)/money/bills/ ("former member"), messages/*.json, tests/integration/finance-removal.test.ts, tests/unit or tests/integration/removal-callers.test.ts (every caller of `removeMember` and `leaveHouse` in src/app also calls `endIncomeOf`), tests/e2e/money-removal.spec.ts
  - **As built**: `endIncomeOf` sits with the other income commands (commands/income.ts). The callers check is src/app/removal-callers.test.ts (a unit test reading the source). The card is money/bills/NeedPayer.tsx; its "Choose a payer" opens the bill's change form, where the payer is picked "from now on".
  - **Acceptance criteria**: as in research R9: income ends with the removal month, entries already added stay, the audit entries name the person who removed (or left); bills keep counting and can be confirmed, with "former member" and the card until a payer is picked "from now on".
  - **Tests**: integration "003 AC-4.7 removing or leaving ends the member's income in the same change" (both paths, audit actor checked); the callers test; e2e "003 AC-4.8 bills of a removed payer wait on Choose a new payer until one is picked".
  - **How to test manually**: quickstart Scenario 4, step 5.

---

## Phase 7: User Story 5 — Refunds (P2)

**Goal**: refunds lower their expense's months, never more than the expense.

**Independent test**: quickstart Scenario 5.

- [x] T018 [US5] Add refunds to the finance module
  - **Blocked by**: T010
  - **Covers**: AC-5.1 (module part), AC-5.2 (module part), AC-5.3, AC-5.4, AC-5.5 (module part), AC-5.6 (module part), AC-5.7 (module part)
  - **Files**: src/modules/finance/commands/{addRefund,updateRefund,deleteRefund,restoreRefund}.ts, commands/updateExpense.ts (`below-refunds`), src/modules/finance/expense-months.ts (refund shares), queries/{getExpense,listDeleted}.ts, schemas.ts, index.ts, tests/integration/finance-refunds.test.ts
  - **As built**: the four commands are in commands/refunds.ts; `getRefund` (with how much this refund may be at most) is queries/getRefund.ts; `getExpense` gains `refunds`. `updateExpense`'s `below-refunds` was already there from T008. "Deleted" lists refunds of expenses that aren't deleted (`refund`).
  - **Acceptance criteria**: as in the contract and research R3, with `data-model.md` `refunds.amount`, `refunds.description`; the expense's row is locked before any refund or amount change; `refund-too-large` carries what's left; refunds of a deleted expense count nowhere and come back with it.
  - **Tests**: integration "003 AC-5.1 a refund is saved with amount, date and description", "003 AC-5.2 a refund over what's left is refused with the remaining amount" (also two refunds at once), "003 AC-5.3 a refund lowers its expense's months, not its own", "003 AC-5.4 a refund follows its expense's category, must and tags", "003 AC-5.5 paid, refunded and final cost", "003 AC-5.6 the amount can't go below the refunds", "003 AC-5.7 editing, deleting and restoring a refund recount the months".
  - **How to test manually**: `npm run test:integration`: passes.

- [x] T019 [US5] Build the refund screens in src/app/(app)/money/expenses/[id]/refund/ and src/app/(app)/money/refunds/
  - **Blocked by**: T018
  - **Covers**: AC-5.1, AC-5.2, AC-5.5, AC-5.6, AC-5.7
  - **Files**: src/app/(app)/money/expenses/[id]/refund/ (page, form, action), src/app/(app)/money/refunds/[id]/, src/app/(app)/money/expenses/[id]/page.tsx (paid, refunded, final cost; its refunds; "Refund"), src/app/(app)/money/settings/deleted/ (refunds), messages/*.json, tests/e2e/money-refunds.spec.ts
  - **As built**: one form for adding and changing a refund (money/refunds/RefundForm.tsx, with how much can still be refunded under the amount); deleting uses money/UndoDelete.tsx. The expense page's "Refunds" card shows paid, refunded and final cost, its refunds, and "Refund" while something is left to refund.
  - **Acceptance criteria**: routes as in [contracts/routes.md](contracts/routes.md); the refund form shows how much can still be refunded.
  - **Tests**: e2e "003 AC-5.1 adding a refund", "003 AC-5.2 too large a refund is refused with what's left", "003 AC-5.5 the expense shows paid, refunded and final cost", "003 AC-5.6 lowering below the refunds is refused", "003 AC-5.7 deleting and restoring a refund".
  - **How to test manually**: quickstart Scenario 5.

---

## Phase 8: User Story 6 — Tags (P2)

**Goal**: what a trip or project cost, across categories and months.

**Independent test**: quickstart Scenario 6.

- [x] T020 [US6] Add tags to the finance module
  - **Blocked by**: T018
  - **Covers**: AC-6.1 (module part), AC-6.2 (module part), AC-6.3 (module part), AC-6.4, AC-6.5 (module part), AC-6.6 (module part), AC-6.7 (module part)
  - **Files**: src/modules/finance/commands/{createTag,renameTag,archiveTag,unarchiveTag,deleteTag,restoreTag,setExpenseTags}.ts, queries/{searchTags,listTags,getTagSummary,listDeleted}.ts, schemas.ts, index.ts, tests/integration/finance-tags.test.ts
  - **As built**: the commands are in commands/tags.ts (`writeExpenseTags` is the one place that writes an expense's tags; `createExpense` and `updateExpense` take `tagIds`), the queries in queries/tags.ts. Creating a tag whose name exists in another case returns the existing tag (taking it out of the archive). `getExpense` gains `tags`; "Deleted" lists tags (`tag`).
  - **Acceptance criteria**: as in the contract and research R11, R14, with `data-model.md` `tags.name` (an existing name in another case picks the existing tag); bills never pass tags on; a tag's totals use final costs over all months and never include bills' expected or estimated amounts.
  - **Tests**: integration "003 AC-6.1 typing suggests unarchived tags and another case picks the same tag", "003 AC-6.2 any number of tags, also on a bill's expense", "003 AC-6.3 a tag's total by category, month and must, refunds included", "003 AC-6.4 an expense with two tags counts fully in both", "003 AC-6.5 renaming keeps names unique ignoring case", "003 AC-6.6 an archived tag isn't suggested but stays on its expenses", "003 AC-6.7 a tag in use can't be deleted".
  - **How to test manually**: `npm run test:integration`: passes.

- [x] T021 [US6] Build the tags field, the tags list and the tag page in src/app/(app)/money/tags/
  - **Blocked by**: T020
  - **Covers**: AC-6.1, AC-6.2, AC-6.3, AC-6.5, AC-6.6, AC-6.7, AC-1.4 (tags part)
  - **Files**: src/app/(app)/money/tags/ (list, [id]), the tags field (Combobox) in src/app/(app)/money/expenses/new/ and src/app/(app)/money/expenses/[id]/, src/app/(app)/money/page.tsx (link to tags), src/app/(app)/money/settings/deleted/ (tags), messages/*.json, tests/e2e/money-tags.spec.ts
  - **As built**: the tags list opens each tag's page; renaming, archiving and deleting are on the tag's page below what it cost (`ManageTag`), rather than on the list. A tag in use shows why it can't be deleted and offers "Archive". The tags field in "More details" creates new names when the expense is saved. tests/e2e/fixtures.ts gains `addTagTo`.
  - **Acceptance criteria**: routes `/money/tags`, `/money/tags/[id]` as in [contracts/routes.md](contracts/routes.md); deleting a tag in use offers "Archive" instead.
  - **Tests**: e2e "003 AC-1.4 more details sets tags", "003 AC-6.1 creating and picking a tag while adding an expense", "003 AC-6.2 removing a tag from an expense", "003 AC-6.3 the tag page's totals", "003 AC-6.5 renaming a tag", "003 AC-6.6 archiving and unarchiving", "003 AC-6.7 delete offers archive for a tag in use".
  - **How to test manually**: quickstart Scenario 6.

---

## Phase 9: User Story 7 — The house's categories and stores (P2)

**Goal**: each house shapes its own category list and keeps its stores.

**Independent test**: quickstart Scenario 7.

- [x] T022 [US7] Build category settings in src/modules/finance/ and src/app/(app)/money/settings/categories/
  - **Blocked by**: T014, T019
  - **Covers**: AC-7.2, AC-7.3, AC-7.4, AC-7.5
  - **Files**: src/modules/finance/commands/{createCategory,updateCategory,reorderCategories,setCategoryHidden,deleteCategory,restoreCategory}.ts, queries/listDeleted.ts, schemas.ts, index.ts, src/app/(app)/money/settings/categories/ (page, forms, actions; EmojiPicker and ColorPicker from spec 002), src/app/(app)/money/settings/deleted/ (categories), messages/*.json, tests/integration/finance-categories.test.ts, tests/e2e/money-categories.spec.ts
  - **As built**: commands/categories.ts (also `isCategoryInUse`, for the delete form); src/modules/finance/default-names.ts reads the default names from messages/*.json, so a new name can't take one (a default category given its own name back is translated again). The list page has up and down, hide and show per category and an "Add a category" form; each category's own page (`/money/settings/categories/[id]`, an address the contract didn't list) renames it, changes its emoji and colour, and deletes it, asking where to move what's in it. New icons in `@/ui`: ChevronUp, ChevronDown. "Deleted" lists categories (`category`, with `defaultKey` for a default one's name).
  - **Acceptance criteria**: as in the contract and research R11, with `data-model.md` `categories.name` (also not a default category's Hebrew or English name), `categories.emoji`, `categories.color`, `categories.sort_order`, `categories.hidden`; `deleteCategory` moves every expense, bill version and period change first, each an audited update, in one transaction.
  - **Tests**: integration "003 AC-7.2 a new or renamed category keeps its name in both languages", "003 AC-7.3 reordering changes pickers and ties", "003 AC-7.4 a hidden category stays on expenses and in totals", "003 AC-7.5 deleting a category in use moves everything first"; e2e of the same four on the settings screen.
  - **How to test manually**: quickstart Scenario 7, steps 1–3.

- [x] T023 [US7] Add stores, the store field and store settings in src/modules/finance/ and src/app/(app)/money/settings/stores/
  - **Blocked by**: T022
  - **Covers**: AC-7.6, AC-1.4 (store part)
  - **Files**: src/modules/finance/commands/{createStore,renameStore,setStoreHidden}.ts, queries/listStores.ts, schemas.ts, index.ts, the store field (Combobox) in src/app/(app)/money/expenses/new/ and src/app/(app)/money/expenses/[id]/, src/app/(app)/money/settings/stores/, messages/*.json, tests/integration/finance-stores.test.ts, tests/e2e/money-stores.spec.ts
  - **As built**: commands/stores.ts and queries/listStores.ts; `createExpense` and `updateExpense` take `storeId` (null for none); `getExpense` gains `store`. Typing a store the house already has (in another case, or hidden) picks it and shows it again.
  - **Acceptance criteria**: as in the contract, with `data-model.md` `stores.name`, `stores.hidden`.
  - **Tests**: integration "003 AC-7.6 a store name in another case picks the same store"; e2e "003 AC-1.4 more details sets a store", "003 AC-7.6 renaming and hiding a store".
  - **How to test manually**: quickstart Scenario 7, step 4.

---

## Phase 10: User Story 8 — Money basics during setup (P3)

**Goal**: a new house sets up contributions and common bills in one step.

**Independent test**: quickstart Scenario 8.

- [x] T024 [US8] Build the "Money basics" step in src/app/(app)/setup/money/
  - **Blocked by**: T017
  - **Covers**: AC-8.1, AC-8.2, AC-8.3, AC-8.4
  - **Files**: src/modules/finance/commands/saveMoneyBasics.ts, index.ts, src/modules/identity/schemas.ts (`setupStepSchema` + `money`), src/modules/identity/queries/getSetupChecklist.ts (the `money` step for admins, house-wide), src/app/(app)/setup/money/ (page, form, action), src/app/(app)/setup/next-step.ts (+ test: after members, to money when released), src/app/(app)/page.tsx (leaves `money` out of the checklist while finance isn't released), messages/*.json, tests/integration/finance-money-basics.test.ts, tests/e2e/setup-money.spec.ts, docs/architecture/data-model.md (identity: setup step `money`, change log) if not already written
  - **As built**: the common bills and their suggested settings are in src/app/(app)/setup/money/common-bills.ts; their names and the contributions' names are sent in the person's language (stored as typed). src/app/(app)/setup/next-step.ts gains `afterMembersStep`, `visibleSteps` (leaves "money" out while finance isn't released) and `stepCount` (4 steps with Money basics, 3 without); the house step, "you" and members pages show it. Spec 002's tests for the guided steps and the checklist (tests/e2e/create-house.spec.ts, setup-members.spec.ts, tests/integration/houses.test.ts) now include the fourth step. `release-gate.test.ts` also checks /setup/money.
  - **Acceptance criteria**: route `/setup/money` as in [contracts/routes.md](contracts/routes.md); the common bills and their suggested settings from the spec's Assumptions; `saveMoneyBasics` creates each filled-in line in one transaction and finishes the step through `identity.finishSetupStep`.
  - **Tests**: e2e "003 AC-8.1 after the members step comes Money basics, skippable", "003 AC-8.2 a contribution per adult and the common bills with their settings", "003 AC-8.4 a house from before shows Money basics in the checklist"; integration "003 AC-8.3 filled-in lines become income and bills, empty ones are ignored".
  - **How to test manually**: quickstart Scenario 8.

---

## Phase 11: User Story 9 — Only the house's adults see its money (P1)

**Goal**: one sweep proving isolation, roles, audit and the switch across everything built.

**Independent test**: quickstart Scenario 9.

- [x] T025 [US9] Check roles, isolation, audit and the release switch across all of money in tests/integration/finance-access.test.ts
  - **Blocked by**: T021, T023, T024
  - **Covers**: AC-9.1, AC-9.2, AC-9.3, AC-9.4, AC-9.5
  - **Files**: tests/integration/finance-access.test.ts (every command and query as admin, adult, another house's member, a newcomer and a removed member), tests/integration/finance-audit.test.ts (every change kind, the job's included), tests/e2e/production/guards.spec.ts (money addresses answer 404 in a production-mode build), src/app/(app)/money/*.test.ts if a page or action was missed, docs/architecture/architecture.md (change log)
  - **As built**: one file, tests/integration/finance-access.test.ts, holds the role, isolation and audit checks (AC-9.1–9.4), driven by tables of every read, list, change and create; the job's "no actor" entries are checked in finance-income.test.ts. The production-mode check is tests/e2e/production/money.spec.ts: production offers only Google sign-in, so the member's session cookies are made with Supabase's own library against the local test login.
  - **Acceptance criteria**: SC-005 and SC-006: every action succeeds for admins and adults of the house and is refused for everyone else, with nothing of another house revealed; every change is in the audit log with who (or no actor for the job), when and what changed; with `finance` off in production every money address is "page not found", the home screen shows no money, and the checklist has no "Money basics".
  - **Tests**: integration "003 AC-9.1 no command or query reaches another house's money", "003 AC-9.2 newcomers and removed members are refused everything", "003 AC-9.3 admins and adults can do every money action", "003 AC-9.4 every money change is in the audit log with its actor"; e2e (production mode) "003 AC-9.5 money addresses are not found while finance is off".
  - **How to test manually**: quickstart Scenario 9.

---

## Phase 12: Release

- [ ] T026 Release Money: run the quickstart and write the release notes in specs/003-money/release-notes.md
  - **Blocked by**: T025
  - **Covers**: none (checks SC-001, SC-002, SC-009 on the real thing)
  - **Files**: specs/003-money/release-notes.md, specs/003-money/tasks.md
  - **Acceptance criteria**:
    - Claude's checks: `npm run check:ac` reports every criterion covered; CI green on `main`; production with the switch off shows no money and 404 for the money addresses; the `finance-income` job runs hourly in production and adds nothing.
    - The owner's checks: quickstart Scenarios 1–8 on a phone, in Hebrew and English; SC-001 (quick add under 5 seconds) timed.
    - The owner turns on `finance` and enters a first real month (SC-009).
  - **Tests**: none new; `check:ac` must pass with every criterion required.
  - **How to test manually**: the release notes' owner section, as in spec 002.

---

## Dependencies and execution order

| Task | Blocked by |
| --- | --- |
| T001 money and month helpers | — |
| T002 finance schema and rules | T001 |
| T003 module start, categories, new-house call | T002 |
| T004 splitting, refund and summary rules | T001 |
| T005 bill-periods rule | T004 |
| T006 AmountInput, CategoryPicker, SegmentedControl, MonthSwitcher | T001 |
| T007 Combobox, MoneyRow, SummaryTiles | T006 |
| T008 module: expenses (US1) | T003, T004 |
| T009 expense screens (US1) | T006, T007, T008 |
| T010 month summary and seeded month (US2) | T005, T009 |
| T011 module: bills, confirming (US3) | T010 |
| T012 bills screens, waiting card (US3) | T011 |
| T013 module: bill changes, skip, stop, delete (US3) | T011 |
| T014 bill change screens (US3) | T012, T013 |
| T015 module: income and the job (US4) | T010 |
| T016 income screens (US4) | T015 |
| T017 removal ends income, new payer card (US4) | T014, T016 |
| T018 module: refunds (US5) | T010 |
| T019 refund screens (US5) | T018 |
| T020 module: tags (US6) | T018 |
| T021 tag screens (US6) | T020 |
| T022 categories (US7) | T014, T019 |
| T023 stores (US7) | T022 |
| T024 Money basics (US8) | T017 |
| T025 access, audit and switch sweep (US9) | T021, T023, T024 |
| T026 release | T025 |

- Phase 2 must be merged before any screen.
- The stories follow priority order: US1, US2, US3 (all P1), then US4–US7 (P2), US8 (P3), and the US9 sweep last, once every action exists.
- T017 needs bills' "from now on" (T014) for picking a new payer. T022 needs T014 and T019 because deleting a category moves bill versions and period changes too. T020 follows T018 because a tag's page shows refunds.
- The repository routine is one task at a time.

## Parallel opportunities

- T004–T005 (arithmetic) and T006–T007 (components) touch neither the migration nor each other's files, so they can be built while T002–T003 wait for review.
- Within US3, T013 (module changes) touches different files from T012 (screens).
- T015 (income), T018 (refunds) only need T010; they touch different module files.

## Implementation strategy

1. **MVP = Phases 1–3**: adults add, edit, delete and restore expenses on the preview. Nothing changes in production (switch off).
2. Add US2 (totals) and US3 (bills): with these three the Sheet's monthly job is covered.
3. Then income, refunds, tags, categories and stores, Money basics, in priority order.
4. Release (T026) only when every criterion is covered and the owner has run the quickstart.

## Notes

- Every new screen calls `requireReleased("finance")`; links, cards and the checklist step on `/` check `isReleased("finance")`. So merging any task is safe for production.
- Every amount from a person goes through `parseShekels`; every amount from the database goes through `toAgorot` (research R1). Every month row is written by `src/modules/finance/expense-months.ts` only.
- Architecture docs and decision-log entries go in the task that makes the change (listed in each task's Files).
