# Contract: finance module

What `src/modules/finance/index.ts` offers other code. Every function takes the request's transaction (`tx`) first and validates its input with a Zod schema from `schemas.ts`. The caller's house comes from `identity.getCurrentMember(tx)`, never from the input. Row-level security, the composite keys and the commit-time check (research R3, R12) enforce the same limits a second time.

Errors: functions throw `FinanceError` with a `code`, which pages and actions translate:

| Code | When |
| --- | --- |
| `not-allowed` | no active member with a login (newcomer, removed member) |
| `not-found` | the record isn't in the caller's house, doesn't exist, or the month isn't a due month of the bill |
| `invalid-member` | a payer, income owner or "for whom" who isn't an active member of the house |
| `refund-too-large` | the refunds would add up to more than the expense; carries `remaining` (agorot) (AC-5.2) |
| `below-refunds` | the expense's new amount is lower than its refunds (AC-5.6) |
| `name-taken` | a category, store or tag name already in use, ignoring case (AC-6.5, 7.6) |
| `category-in-use` | deleting a category with expenses or bills without saying where to move them (AC-7.5) |
| `tag-in-use` | deleting a tag that's on an expense; archive instead (AC-6.7) |
| `paid-again` | restoring an expense whose bill period was paid again meanwhile (research R10) |
| `invalid` | the input breaks a rule the database checks (an amount, a length, a month); Zod refusals are reported the same way by the pages |

"Already paid" isn't an error: `confirmBillPeriod` returns the existing expense with `alreadyPaid: true` (research R6).

## Pure functions (no database; unit-tested exhaustively)

| Function | Does | Research |
| --- | --- | --- |
| `splitOverMonths(amount, months)` | parts per month, leftover in the first | R2 |
| `refundShares(monthAmounts, refunded)` | each month's share of the refunds, never above its amount | R3 |
| `billPeriods(bill, versions, storedPeriods, upTo, today)` | every period due up to a month: due date, months covered, amount, expected or estimate, status (open, confirmed, skipped), waiting, and what counts in which month on `today` | R5 |
| `summarizeMonth({ real, billParts, income, categoryOrder })` | the month summary, by category (ties in the house's `categoryOrder`) and by must | R14 |

`src/lib/money.ts` (`parseShekels`, `toAgorot`) and `src/lib/months.ts` (`todayIn`, month arithmetic) are shared helpers outside the module (R1, R4).

## Queries

| Function | Returns | Covers |
| --- | --- | --- |
| `getMonthSummary(tx, month)` | income, expenses, what's left, estimated and expected part, "includes estimates", categories (total, largest first), must and nice-to-have totals | AC-2.1–2.5 |
| `listMonthExpenses(tx, month, { categoryId? })` | the month's expenses newest first: amount (final cost in that month), category, description, payer label, chips (nice-to-have, estimate, expected, refunded), source. Unpaid bill parts are listed too, marked | AC-1.5 |
| `getExpense(tx, id)` | every field, source with a link target, paid, refunded and final cost, refunds, tags, for whom | AC-1.6, 1.9, 5.5 |
| `listWaitingBills(tx)` | periods waiting for an adult: bill, due date, amount, fixed or variable | AC-3.6 |
| `listBillsNeedingPayer(tx)` | bills whose current payer isn't an active member | AC-4.8 |
| `listBills(tx)` | active bills with current amount, frequency, next due date, fixed or variable, payer label | AC-3.11 |
| `getBill(tx, id)` / `getBillPeriod(tx, id, month)` | the bill with its recent and next periods / one period | AC-3.7, 3.8 |
| `listMonthIncome(tx, month)` / `listRecurringIncome(tx)` | entries with whose and kind / recurring incomes with current amount | AC-4.5 |
| `listCategories(tx, { includeHidden })` / `listStores(tx, …)` / `searchTags(tx, text)` / `listTags(tx)` | for pickers and settings; names already translated or as typed | AC-6.1, 7.1, 7.6 |
| `getTagSummary(tx, id)` | the tag's total, by category, month and must; its expenses with refunds | AC-6.3, 6.4 |
| `listDeleted(tx)` | deleted money records of every kind, with kind, label, who and when | AC-1.7 |

## Commands

| Function | Input | Effect | Covers |
| --- | --- | --- | --- |
| `setUpHouseMoney(tx)` | — | adds the default categories (once); called by the new-house action after `identity.createHouse` | AC-7.1 |
| `createExpense(tx, input)` | amount, categoryId, isMust?, paidOn?, paidBy?, paymentMethod?, description?, tagIds?, storeId?, forWhom? | expense and its month row; source `manual` | AC-1.2–1.4 |
| `updateExpense(tx, id, input, scope?)` | any field; `scope` `this` or `from-now-on` for an expense from a bill | rewrites month rows and refund shares; `from-now-on` also adds a bill version | AC-1.6, 1.8, 5.6 |
| `deleteExpense` / `restoreExpense(tx, id)` | | soft delete or restore; a bill's period goes back to waiting or is confirmed again | AC-1.7 |
| `addRefund(tx, expenseId, input)` / `updateRefund` / `deleteRefund` / `restoreRefund` | amount, receivedOn?, description? | locks the expense, checks the limit, recomputes refund shares | AC-5.1–5.7 |
| `createBill(tx, input)` | AC-3.1's fields | bill and its first version | AC-3.1 |
| `updateBill(tx, id, input, { scope, dueMonth })` | amount, category, must, payer, payment method, name, end date | `this`: the period's row; `from-now-on`: a version from that due month | AC-3.8, 3.9, 4.8 |
| `skipBillPeriod` / `restoreBillPeriod(tx, id, dueMonth)` | | soft-deletes or restores the period's row | edge case |
| `confirmBillPeriod(tx, id, dueMonth, input)` | paidOn?, amount?, coversFrom?, coversMonths? | locks the bill; creates the expense once; variable: sets the bill's amount from the next period | AC-3.3, 3.7 |
| `confirmPastBillPeriods(tx, id)` | | confirms every waiting period of the bill with its own date and amount | edge case |
| `deleteBill` / `restoreBill(tx, id)` | | restore sets `resumes_on` to this month | AC-3.10 |
| `createRecurringIncome(tx, input)` / `updateRecurringIncome(tx, id, input, { scope, month })` / `deleteRecurringIncome` / `restoreRecurringIncome` | name, amount, memberId or household, start month, end month | adds the due entries at once (`addDueIncome`) | AC-4.1, 4.4, 4.6 |
| `addOneOffIncome(tx, input)` / `updateIncomeEntry` / `deleteIncomeEntry` / `restoreIncomeEntry` | amount, receivedOn?, memberId or household, description? | | AC-4.3–4.5 |
| `endIncomeOf(tx, memberId)` | | ends that member's recurring income with this month; called by the remove and leave actions before identity's own call | AC-4.7 |
| `createTag` / `renameTag` / `archiveTag` / `unarchiveTag` / `deleteTag` / `restoreTag` | name | | AC-6.1, 6.5–6.7 |
| `setExpenseTags(tx, expenseId, tagIds)` | | adds and soft-deletes tag links | AC-6.2 |
| `createCategory` / `updateCategory` / `reorderCategories` / `setCategoryHidden` / `deleteCategory(tx, id, moveTo?)` / `restoreCategory` | name, emoji, colour; ordered ids; moveTo | `deleteCategory` moves everything to `moveTo` first | AC-7.2–7.5 |
| `createStore` / `renameStore` / `setStoreHidden` | name | | AC-7.6 |
| `saveMoneyBasics(tx, input)` | contributions per member, bills with amounts and settings | recurring incomes and bills for filled-in lines; marks the step (through `identity.finishSetupStep`) | AC-8.3 |

## The job

| Function | Run by | Does | Covers |
| --- | --- | --- | --- |
| `addMissingIncome(tx)` | the money screen, Income and the year view, before they read | `addDueIncome` for the caller's house; adds nothing when every month is there. An entry it adds has the person who opened the screen as its author | AC-4.2 |
| `addDueIncomeForAllHouses(tx)` | `finance-income` job (`src/lib/jobs/registry.ts`), hourly | for each house that isn't deleted (none in production while `finance` is off): `addDueIncome` for its "today"; skips income of members who aren't active | AC-4.2, 9.5, SC-004 |

## Uses from other modules

- `identity`: `getCurrentMember` (house, time zone, role), `getMemberLabels` (names, "former member"), `listMembers` (pickers), `finishSetupStep` (Money basics).

Nothing in `identity` imports `finance` (research R9).
