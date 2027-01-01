# Research: Money

Decisions behind [plan.md](plan.md), checked against the code on `main` on 2026-12-08 (after spec 002 and PR #69). Spec 001's and spec 002's decisions ([001](../001-foundation/research.md), [002](../002-houses-and-members/research.md)) still hold; this file only adds what money needs. No new dependency is needed.

Money is the feature where a small mistake is silently wrong for months. So the rules below are written to be checked three ways: a pure function with exhaustive unit tests, the module's integration tests, and a database check that refuses to save numbers that don't add up (R3).

## R1. Amounts: agorot from the keyboard to the total

- **Decision:**
  - **Stored:** `bigint` agorot in every money column (constitution III), with a `check` of 1 to 999,999,999 (₪0.01 to ₪9,999,999.99, AC-1.3) on every amount someone types.
  - **Typed:** the amount field is text with the phone's decimal keypad (`inputmode="decimal"`). One parser, `parseShekels` in `src/lib/money.ts`, turns `"1,250.5"` or `"1250,50"` into `125050` by reading the digits as text: whole shekels, then at most two decimal digits. It never multiplies a float. Anything else (three decimals, letters, a minus sign, empty, zero, over the limit) is refused with a translated message. The finance module's Zod schemas use it.
  - **In TypeScript:** amounts are `number` agorot. Every value read from the database goes through `toAgorot`, which refuses anything that isn't a safe integer. The largest possible total (thousands of expenses at the limit) stays far below `Number.MAX_SAFE_INTEGER` (about 9 × 10¹⁵).
  - **Adding up:** in SQL with `sum(...)` over `bigint`, read back through `toAgorot`; or in TypeScript over integers. Never through `numeric` division.
  - **Shown:** spec 001's `formatMoney` (`₪1,250.00`), and `-₪320.00` for a negative "what's left" (edge case).
- **Rationale:** one parser and one reader keep floats out of every path. Text-based parsing accepts both the dot and the comma people type on Hebrew keyboards.
- **Alternatives:** `numeric(12,2)` shekels (against constitution III); `inputmode="numeric"` (no decimal point on iPhones); a money library (a dependency for two small functions).

## R2. Splitting an amount over months

- **Decision:** one pure function, `splitOverMonths(amount, months)` in the finance module, used everywhere an amount covers several months (spread bills, estimates, expected amounts):
  - each month gets `floor(amount / n)`;
  - the first month also gets the remainder (`amount − n × floor(amount / n)`, at most `n − 1` agorot).

  Example: ₪1,000.01 over 3 months is ₪333.35, ₪333.33, ₪333.33 (AC-3.4, FR-007).
- **Where it's stored:** `finance.expense_months` holds one row per month an expense counts in, with that month's amount (data-model.md). An ordinary expense has one row, its date's month. The rows are rewritten by the module whenever the expense's amount, date or covered months change.
- **Tests:** an exhaustive unit test runs every amount from 1 to 10,000 agorot over 1 to 12 months, plus the maximum amount: the parts always add up to the amount, differ by at most the remainder, and the first is the largest.
- **Rationale:** the spec fixes the rule (leftover in the first month). Storing the rows makes every month total a plain `sum`, the same rows the dashboard will use later.

## R3. Refunds: which months they lower

- **Decision:**
  - **The rule (AC-5.3):** let an expense's month amounts be `a₁…aₙ` (in month order, adding up to `A`) and its refunds add up to `R ≤ A`:
    1. each month's share of the refund is `floor(R × aᵢ / A)`;
    2. the agorot left over (fewer than `n`) go one each to the months whose share was rounded down, earliest month first.

    No month's share can then exceed its amount, so no month goes below zero. When everything is refunded, each month's share is exactly its amount. Example: ₪3.00 over 3 months (₪1.00 each), ₪2.00 refunded: each share rounds down to ₪0.66 (₪1.98 in all), and the 2 agorot left go to the first two months: ₪0.67, ₪0.67, ₪0.66.
  - **Stored:** each `expense_months` row has `refunded`, its share of the expense's refunds. The module recomputes all of an expense's rows whenever one of its refunds is added, changed, deleted or restored, or its amount or months change. A month total is then `sum(amount − refunded)`.
  - **A refund only ever counts in its expense's months**, never by its own date. Its date is shown, not counted.
  - **The limit (AC-5.2, AC-5.6):** the module locks the expense's row (`for update`) before adding or changing a refund or the expense's amount, so two refunds at once can't add up to more than the expense.
  - **Checked by the database at commit:** a deferred constraint trigger, `finance.check_expense_months`, runs once per touched expense when the transaction commits. It refuses the whole change unless the expense isn't deleted and:
    - its month rows add up to its amount;
    - every row has `0 ≤ refunded ≤ amount`;
    - the `refunded` values add up to its refunds that aren't deleted, which add up to no more than the amount.

    A bug in the module then fails loudly instead of saving a wrong month.
- **Tests:** an exhaustive unit test over small amounts, 1–12 months and every possible refund total; pgTAP for each refusal of the commit-time check; integration tests for AC-5.x.
- **Rationale:** spec 001's data model left the exact rounding to this plan. "Largest share first" rules are harder to explain; "earliest month first" matches the leftover rule of R2.
- **Alternatives:** working out refund shares on every read (every month query would need each expense's whole history); putting the whole leftover in the first month (can go below zero, for example ₪1/₪1/₪1 with ₪2 refunded).

## R4. Months, "today" and the house time zone

- **Decision:**
  - **A month** is the date of its first day (`date`, for example `2027-03-01`) in the database and `"2027-03"` in addresses and TypeScript. `src/lib/months.ts` holds pure helpers on these strings (`addMonths`, `monthOf(date)`, `lastDayOf(month)`, `monthsBetween`), with no time zone involved.
  - **Dates** (an expense's date, a refund's date, a bill's payment date) are `date` columns: a day in the house's calendar, never a moment.
  - **"Today" and "this month"** come from one function, `todayIn(timeZone)` (in `src/lib/months.ts`, using `Intl.DateTimeFormat` with the house's time zone), called once per request with `identity.houses.time_zone` (`Asia/Jerusalem`). The daily job calls it per house.
  - **Never** `new Date().getMonth()`, `CURRENT_DATE` or the server's time zone. A lint rule bans `getMonth`, `getDate` and `getFullYear` in `src/modules/finance/`.
- **Tests:** unit tests at 23:59 and 00:00 Israel time on the last day of a month, across both daylight-saving changes, and on 29 February.
- **Rationale:** a `date` has no time zone to get wrong. Only "today" needs one, and it is computed in one place (edge case "times near midnight").

## R5. Recurring bills: periods worked out, not created ahead

- **Decision:**
  - **A bill's periods are worked out when needed, not stored in advance.** A period is one payment of a bill, named by its **due month**: the first payment's month, plus 1, 2 or 12 months at a time.
  - **Due date:** the first payment date's day in the due month, or the month's last day when that day doesn't exist (AC-3.2).
  - **Months a period covers:**
    - counted in the month paid: the due month;
    - spread, "before": the `n` months before the due month;
    - spread, "from the payment month": the due month and the `n − 1` after it.

    `n` is 1, 2 or 12 by frequency (AC-3.4).
  - **Which periods exist:** from the first payment date, while the due date is on or before the end date (AC-3.9), and from `resumes_on` when the bill was restored (R10).
  - **Stored rows:** `finance.recurring_periods` gets a row only when a period differs from what the bill says:
    - **confirmed:** links the expense it became;
    - **changed "just this one":** amount, category, must, payer or payment method for that period only;
    - **skipped:** the period's row is soft-deleted, which can be restored from "Deleted".

    One row per bill and due month at most, deleted rows included (a unique index).
  - **What counts in a month (AC-2.2, AC-3.2, AC-3.5):** an unconfirmed, not-skipped period adds its amount to each month it covers once that month has begun (on or before this month). Its amount is the period's own change, or else the bill's amount for that period (R7), split with R2:
    - a fixed bill's part is marked **expected**;
    - a variable bill's part is marked **estimate**.

    A month already covered by a confirmed period of the same bill gets no estimate from another period (edge case "different months than expected").
  - **Waiting (AC-3.6):** an unconfirmed, not-skipped period whose due date is today or earlier. It stays waiting however many months pass.
  - **A first payment date in the past:** the periods since then exist at once, so they count and wait. The setup form shows how many, and "Mark them all as paid" confirms each one (edge case).
  - **One pure function**, `billPeriods(bill, versions, storedPeriods, upTo)` in the finance module, does all of this. The month summary, the waiting card, the bills list and the bill's page all use it. It is unit-tested on every frequency, both spread choices, the 29th–31st, end dates, restored bills and past first dates.
- **Rationale:**
  - Bills turn into expenses only when an adult confirms them (FR-012a), so a daily job creating periods would only store what can be worked out. It would also need its own catch-up, and its own fix whenever a bill is edited.
  - Working them out means a changed bill is right at once, everywhere.
  - A house has tens of bills at most, a few periods a year each: trivial to compute per request.
- **Changes:** [architecture.md](../../docs/architecture/architecture.md)'s jobs table drops "Create recurring bill periods"; the data model's `recurring_periods` becomes "periods that differ from the bill" (decision #58).
- **Alternatives:** a daily job creating every period (the old data-model sketch: more stored state that can go stale, and a job the spec doesn't need for bills).

## R6. Confirming a bill exactly once

- **Decision:** "Paid" and "Enter amount" (AC-3.3, AC-3.7) call `confirmBillPeriod`, which in one transaction:
  1. locks the bill's row;
  2. inserts or updates the period's row;
  3. if it is already confirmed, returns the existing expense with "already paid" and creates nothing (two phones, SC-004);
  4. otherwise creates the expense (source `recurring`, its source id the period), its month rows, and marks the period confirmed.

  The unique index on (bill, due month) is the second guard.
- **"Mark them all as paid"** confirms each past period in the same transaction, each with its own due date and amount.

## R7. Bill and income versions: "just this one" and "from now on"

- **Decision:**
  - **Versions:** a bill's amount, category, must, payer and payment method live in `recurring_expense_versions`, each with `effective_from` (a due month). A period uses the latest version starting on or before its due month. Recurring income works the same way with `income_versions` (monthly amount, from a month).
  - **"From now on"** from a period adds a version from that period's due month and leaves earlier periods alone (FR-016). If that month already has a version, it is updated instead.
  - **"Just this one"** changes only the period's own row (R5), or only that month's income entry.
  - **Editing an expense that came from a bill (AC-1.8):** the edit is saved on the expense. "From now on" also adds a bill version from that period.
  - **Entering a real variable bill (AC-3.7, FR-015):** it also sets the bill's amount from the next period on, so later estimates follow it. If the real bill covered a different number of months than the bill's `n`, the new amount is `floor(real × n / months entered)`. This is recorded in the audit log as the adult's change, like any other.
  - **The amount on a bill is per payment**, also for spread bills. The form shows what it means per month as you type ("₪840 every 2 months = ₪420 a month"). **For the owner:** see the plan's flagged points.
- **Rationale:** the data model already had versions. Estimates that are just "the bill's current amount" leave one rule to test instead of two (no separate "last real bill" lookup).
- **Alternatives:** working out estimates from the last real bill on every read (a second source for the same number, and unclear when a later "from now on" change should win).

## R8. Income and the daily job

- **Decision:**
  - **Entries:** recurring income has one `income_entries` row per month, unique per income and month, deleted rows included. So a deleted month isn't added again, and two runs can't add it twice (AC-4.2, SC-004). One-off income is an entry with no income, with its date, counting in its date's month (AC-4.3).
  - **Adding them:** `addDueIncome(tx, house, today)` adds every missing entry for every active recurring income of the house, from its start month (or `resumes_on`) up to this month and its end month, with that month's version amount. It runs:
    - right after a recurring income is created or restored, in the same transaction, so this month shows at once;
    - before a screen with income or the balance is read (`addMissingIncome`: the money screen, Income and the year view), so a job that didn't run can't leave a month without its income (added 2027-01-01, decision #113);
    - in the **daily job**, `finance-income`, for every house.
  - **The job:**
    - **When:** hourly, at minute 5 (`5 * * * *`), so entries appear within an hour of midnight in the house's time zone whatever the season. Running often is harmless: it only fills gaps.
    - **Which houses:** it skips deleted houses, and in production it adds nothing while the `finance` switch is off (FR-012, AC-9.5).
    - **Removed members:** it also skips income whose member is no longer active, as a safety net under R9.
    - **How it runs:** in spec 001's job runner (`withSystemTransaction`). Its rows have no member as `created_by` and no actor in the audit log, which the app shows as "Homi" (AC-9.4).
    - **Catching up:** it fills every missed month, so missed runs catch up by themselves (edge case).
  - **Registered:** in `src/lib/jobs/registry.ts`, with a `cron.schedule` line in spec 003's migration, as architecture.md describes.
- **Rationale:** the spec has the job add income (AC-4.2). Adding the current month right away also avoids "I set it up and nothing shows until tomorrow".

## R9. When a member is removed or leaves (FR-017a, AC-4.7, AC-4.8)

- **Decision:**
  - **Income:** the money side is a finance function, `endIncomeOf(tx, memberId, month)`. It sets `ends_on` to the removal month on that member's recurring incomes that end later or never. Its audit entries are written by the same person in the same transaction as the removal.
  - **Who calls it:** the **pages' actions**, not the identity module. The members screen's "Remove" and the profile's "Leave house" call it in the same `withUserTransaction` as `removeMember` / `leaveHouse`, and **before** them: once someone has left, row-level security no longer lets them change the house's money.
  - **Why not inside identity:** `identity.removeMember` can't call finance, because finance already uses identity (members, names), and the `boundaries` check forbids circular imports. Composing both calls in the page's action is the architecture's rule 3 (one transaction, direct calls).
  - **Safety net:** the daily job adds no income for a member who isn't active (R8). So a future removal path that forgot the call (account erasure, when it's built) still adds no money for that person. That spec must still call `endIncomeOf` to record it.
  - **Bills:** nothing changes on removal. A bill whose current payer isn't an active member is found when the card is shown ("Choose a new payer", AC-4.8), and "former member" comes from `identity.getMemberLabels`. Picking a payer is an ordinary "from now on" change (R7).
  - **Restored with the house:** a restored member's income isn't restarted (edge case). Their `ends_on` stays.
- **Test:** an integration test per path (remove, leave) checks the income ends and the audit entries name the remover. A test lists every caller of `removeMember` and `leaveHouse` in `src/app` and fails if one doesn't also call `endIncomeOf`.

## R10. Deleting, undo, "Deleted" and restoring

- **Decision:**
  - **Soft delete for everything**, with spec 001's helpers. "Undo" is spec 001's `toast` with an action that calls the matching restore (AC-1.7).
  - **"Deleted"** in money settings lists deleted expenses, refunds, bills, incomes, income entries, skipped bill periods, tags and categories, newest first, with who deleted them and when. Each one can be restored.
  - **What deleting hides, and restoring brings back:**
    - **An expense:** its refunds and month rows count only while it isn't deleted. They are hidden with it and come back with it, without being deleted themselves (edge case).
    - **A bill or recurring income:** its future and unpaid periods disappear (worked out, R5). Restoring sets `resumes_on` to the first day of the current month, so the periods or entries missed while it was deleted aren't added (AC-3.10, AC-4.6).
  - **An expense that a bill period became:**
    - **Deleted:** the period goes back to waiting, so the bill isn't silently lost.
    - **Restored:** the period is confirmed by it again. If the period was paid again in the meantime, restoring is refused with a message. **For the owner:** see the plan's flagged points.
  - **A category with expenses (AC-7.5):** `deleteCategory(tx, id, moveTo)` moves every expense, bill version and period change to `moveTo` (each an audited update), then deletes the category, all in one transaction.

## R11. Categories, stores and tags

- **Decision:**
  - **Default categories:**
    - **Stored with a key, not a name:** `default_key` (`housing`, `bills`, `supermarket`, …) and a `name` that stays empty until someone renames it. Pages show `name` if set, else the translation of the key from `messages/*.json`. So the default list is in Hebrew and English, and a renamed or new category shows as typed in both languages (AC-7.1, AC-7.2; spec assumption).
    - **Seeded by one database function,** `finance.add_default_categories(house)`, with the 14 categories from finance.md in order, each with an emoji and a member colour. It is called by:
      - the finance migration, for every existing house;
      - the seed, for the test houses (migrations run before the seed);
      - `finance.setUpHouseMoney(tx)`, which the new-house action calls right after `createHouse`, in the same transaction.

      It does nothing for a house that already has categories.
  - **Names:**
    - **Normalised:** trimmed, with spaces inside collapsed, before saving (edge case).
    - **Unique ignoring case:** a unique index on `(house_id, lower(name))` over rows that aren't deleted (tags, stores, renamed or new categories). A new category may not use a default category's Hebrew or English name either (module check).
  - **Lengths:** categories 1–30, stores 1–40, tags 1–40 characters.
  - **Typing a tag or store** suggests the house's matching names (`ilike` on a few dozen rows; no search library). Typing an existing name in another case picks it (AC-6.1).
  - **Hidden and archived:** a hidden category or store, or an archived tag, isn't offered in pickers but stays everywhere it's used (AC-6.6, AC-7.4, edge case).
  - **Order:** `sort_order` on categories; reordering rewrites the order of the whole list in one transaction (AC-7.3).
  - **Category look:** an emoji (spec 002's `EmojiPicker`) and one of the 12 member colours (`ColorPicker`), so no new colour scale.

## R12. Isolation, roles and references between rows

- **Decision:**
  - **Every finance table** is a household table set up with `platform.enable_household_table`: row-level security, audit columns and log, soft delete, no hard delete. Spec 001's convention test picks them up.
  - **No role rules** beyond membership: admins and adults are equal in money (AC-9.3), and kids have no login. When kids log in (phase 2), a restrictive policy will be added.
  - **A reference can never point into another house.** Every reference from a finance row to another house row is a composite foreign key on `(house_id, id)`: category, store, tag, expense, bill, income, and the members in payer, for whom and income owner. So the database refuses, for example, an expense in House A whose payer is a member of House B, even when row-level security would let the insert through. This needs a unique constraint on `identity.members (house_id, id)`, added by spec 003's migration (a one-line identity change; decision #61).
  - **Active payers:** the module checks that a newly chosen payer, income owner or "for whom" is an active member of the house (AC-1.4). Old rows keep pointing to former members.
  - **Not exposed:** the `finance` schema stays off Supabase's REST API (decision #34).
- **Tests:** spec 002's isolation suite gains every finance table (read, insert, update and soft delete from another house; a newcomer; a removed member), plus one test per composite key (SC-005, SC-006).

## R13. Screens, forms and the release switch

- **Decision:**
  - **Forms:** server actions with the finance module's Zod schemas, translated error keys, as in spec 002 (R11 there). Lists refresh with `revalidatePath` after each action. Other phones see changes on their next load; money doesn't need realtime ("shows at once for everyone" means on the next screen they open, AC-1.6).
  - **Quick add (SC-001):**
    - a page at `/money/expenses/new`, reached from "+ Expense" on the home screen and the money screen;
    - the amount field has focus and the decimal keypad, under it the category grid (the house's visible categories, in order), then "must / nice-to-have", then Save;
    - "More details" opens the rest on the same page, without losing what was typed;
    - after saving, the person goes back to where they came from with a short toast.
  - **Month in the address:** `/money?month=2027-03`, default this month (R4). Previous and next move one month (AC-1.5).
  - **Release switch:** a new row `finance`, off, and `"finance"` in `FEATURES` (FR-029). While it's off in production:
    - every `/money/...` page and `/setup/money` answers "page not found";
    - the home screen shows no "Money" link, "+ Expense" button or bill cards;
    - the setup checklist leaves out the "Money basics" step;
    - the job adds no income (R8).
  - **The new-house flow** goes to `/setup/money` after `/setup/members` only while finance is released.
  - **Setup step:** spec 002's `setup_steps` gains `money`: house-wide, admins only, like `members` (FR-024). Its `check` constraint and `setupStepSchema` grow by one value. Houses created before spec 003 show it on the checklist (AC-8.4; spec 002 R10 predicted this).
- **Routes:** [contracts/routes.md](contracts/routes.md).

## R14. Month summary, by category and the tag page

- **Decision:** one query per screen, made of two parts:
  - **Real amounts, added up in SQL:** `expense_months` joined to expenses that aren't deleted, summed as `amount − refunded`, by category and by must. Plus income entries summed by month.
  - **Expected and estimated amounts:** `billPeriods` (R5) for the house's bills, kept separate so they can be marked.

  A pure function, `summarizeMonth(real, billParts, income)`, makes:
  - income, expenses and what's left;
  - the estimated and expected part of expenses, and whether the month "includes estimates";
  - the category list, largest first, ties in the house's category order;
  - the must and nice-to-have totals.

  Category totals and must plus nice-to-have each add up exactly to the expense total (AC-2.4, AC-2.5).
- **Tag page (AC-6.3):** the same real amounts for the tag's expenses, over all months, by category, month and must. Bills' expected and estimated amounts never count on a tag, because a recurring bill doesn't pass tags on.
- **Tested against hand-worked numbers (SC-002):** the seed's House A month (R16) has its expected totals written by hand in the test, not computed by the code under test.

## R15. UI components

- **Decision:** new components in `@/ui`, each in the gallery with tests:
  - **AmountInput:** the decimal keypad, a ₪ sign at the start, isolated direction, and errors from `parseShekels`.
  - **CategoryPicker:** a grid of emoji and name.
  - **SegmentedControl:** for must / nice-to-have, and "just this one / from now on".
  - **MonthSwitcher:** previous, month name, next.
  - **Combobox:** suggest or create, for tags and stores.
  - **MoneyRow:** amount, label, avatar and status chips.
  - **SummaryTiles:** income, expenses and what's left.

  The status chips use `Chip` (estimate, expected, nice-to-have, refunded, former member). If a tone is missing, it is added to `Chip`. `ChecklistCard` (spec 002) shows "Bills waiting for you" and "Choose a new payer". Toast with "Undo" exists (spec 001, T033).
- **Charts:** none (milestone 3).

## R16. Test data and test names

- **Decision:**
  - **Seed:** House A gets a month of example money (this month and the last), so the preview can be tested without typing a month in:
    - about 15 expenses, one nice-to-have and one in the future;
    - a fixed monthly mortgage, with last month paid and this month expected;
    - a variable electricity bill, every 2 months, spread "before", with one real bill;
    - each adult's contribution and the child allowance;
    - a partial refund on last month's flight;
    - the tag "Greece 2026" on three expenses.

    House B gets only its default categories, for isolation tests. All amounts are made up; nothing personal.
  - **Unit tests:** exhaustive tests for R2 and R3, table tests for R4, R5 and R14.
  - **pgTAP:** composite keys, the commit-time check (R3), unique names and the periods index.
  - **Integration:** every finance command as admin, adult, another house's member, a newcomer and a removed member. The job twice, and after missed days (SC-004). Two confirmations at once.
  - **End-to-end:** each user story at phone size in both languages.
  - **Names:** start with `003 AC-x.y` (decision #54).
