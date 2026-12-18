# Contract: routes

Addresses added or changed by spec 009. Spec 003's and spec 008's route contracts still hold for everything else.

- **Gated:** the dashboard parts need both `finance` and `dashboard` released (research R11). While `dashboard` is off in production, `/money` shows spec 003's month summary exactly as before, and the new address answers "page not found".
- **Member:** signed in with an active membership. Every member with a login is an adult (kids have no login), so this is the adults rule (AC-8.1).

| Route | Who | Gated | Behaviour | Covers |
| --- | --- | --- | --- | --- |
| `/money?month=YYYY-MM` | Member | `finance`; dashboard part `dashboard` | The month picker, then **the dashboard** in place of spec 003's month summary, then the month's expense list as before (same picker, same `&category=` filter).<br>**The dashboard, in this order:**<br>1. Income, expenses, what's left, and how much is estimated or expected (`SummaryTiles`).<br>2. Spending by category (`PieChart` with its list; each row opens `?month=…&category=<id>#month-expenses`).<br>3. Must vs. nice-to-have (`ShareBar`).<br>4. Budgets (`ProgressBar` per category, the total line, "No budgets set" with a link).<br>5. The trend: 12 months ending at the picked month (`TrendChart`).<br>6. Stores, Tags, and Upcoming large expenses (each only when it has something; Upcoming only on the current month).<br>**Layout:** on phones it's one column with the list after it. From 1024 px the dashboard takes the side column as the month summary did (spec 006, `Columns`), with the trend across the full width above the list.<br>**Empty month:** "Nothing in this month yet" with "+ Expense". | AC-3.1–3.9, 4.1–4.6, 5.1–5.4, 6.1–6.4 |
| `/money/settings` | Member | `finance` | Gains a **Budgets** row (only when `dashboard` is released). | AC-1.1 |
| `/money/settings/budgets` | Member | `finance` + `dashboard` | **New.** Every category that isn't hidden, in the house's order, each with this month's budget or "No budget". Then "Hidden categories with a budget", when there are any. Tapping a category opens a `BottomSheet` with the amount (`AmountInput`) and Save, plus "Remove budget" when it has one. Removing shows the undo toast. A line at the top says changes apply from this month on. | AC-1.1–1.5 |
| `/` (Today) | Member | section: `finance` + `dashboard` | A new **Budget** section right after the bills sections (second column from 1024 px): "This month: ₪6,430 of ₪9,300 budgeted (69%)" and each category at 80% or more, opening `/money`. Hidden when the month has no budgets. | AC-7.1–7.3 |
| `/profile/notifications` | Member | type: `dashboard` | "Budget alerts" joins the list of types while `dashboard` is released (spec 008's filter by `typeFeature`). | AC-2.9 |
| `/notifications` | Member | `notifications` | Budget alerts appear in the list; tapping one opens `/money?month=YYYY-MM`. | AC-2.1, 2.2 |

**Rules for the changed routes**

- **Server actions:** `setBudget` and `removeBudget` (in `src/app/(app)/(shell)/money/settings/budgets/actions.ts`) validate with finance's Zod schemas, run in one user transaction, and revalidate `/money`, `/money/settings/budgets` and `/`. Errors come back as `FinanceError` keys.
- **Not found:** a category id that isn't the caller's house, or is deleted, answers `not-found`, the same as every other money id.
- **Numbers:** every amount through `formatMoney`, every month through the app's month format. Hatched amounts carry "estimated" in their text and in the chart's hidden table (AC-3.6, AC-3.9).
- **Direction:** charts follow the reading direction (logical start and end). In Hebrew the trend runs from right (oldest) to left (the picked month).
