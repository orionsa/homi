# Contract: routes

Addresses added or changed by spec 003. Spec 001's and spec 002's route contracts still hold for everything else.

- **Gated:** when the `finance` release switch is off in production, the address answers "page not found" and links to it aren't shown (FR-029, AC-9.5).
- **Member:** signed in with an active membership. Others are sent to `/no-house`, as before.

Every money page is open to every member with a login, admins and adults alike (AC-9.3). Kids have no login.

| Route | Who | Gated | Behaviour | Covers |
| --- | --- | --- | --- | --- |
| `/` | Member | Partly | Spec 002's home, plus: a "Money" link, a "+ Expense" button, the "Bills waiting for you" card and the "Choose a new payer" card (each only when something is in it), and "Money basics" in the setup checklist for admins until it's finished. | AC-3.6, 4.8, 8.4 |
| `/money?month=YYYY-MM` | Member | Yes | The month (default: this month in the house's time zone; previous and next).<br>**Top:** income, expenses, what's left; how much is estimated or expected; "includes estimates".<br>**Then:** must vs. nice-to-have, "By category" (largest first; tapping one filters the list), the two cards, and the month's expenses, newest date first, with the category filter.<br>**Links:** Income, Recurring bills, Tags, Money settings, "+ Expense". | AC-1.5, 2.1–2.5, 3.6, 4.8 |
| `/money/expenses/new` | Member | Yes | Quick add: amount (focused, decimal keypad), category grid, must / nice-to-have, Save. "More details" on the same page: date, paid by, payment method, description, tags, store, for whom. `?back=` returns to the page it came from (same-site paths only, spec 001's `safe-next`). | AC-1.1–1.4, SC-001 |
| `/money/expenses/[id]` | Member | Yes | The expense: every field, editable; where it came from (with a link to its bill); paid, refunded and final cost; its refunds; "Refund"; "Delete" with "Undo". For an expense from a bill, changing amount, category, must or payer asks "just this one" or "from now on". | AC-1.6–1.9, 5.5, 5.6 |
| `/money/expenses/[id]/refund` | Member | Yes | Add a refund: amount, date received (today), description. Shows how much can still be refunded. | AC-5.1, 5.2 |
| `/money/refunds/[id]` | Member | Yes | Edit or delete a refund. | AC-5.7 |
| `/money/income?month=YYYY-MM` | Member | Yes | The month's income entries (amount, whose, recurring or one-off) and the house's recurring incomes. "+ Income". | AC-4.5 |
| `/money/income/new` | Member | Yes | One-off (amount, date, whose, description) or recurring (name, monthly amount, whose, start month, end month). | AC-4.1, 4.3 |
| `/money/income/entries/[id]` | Member | Yes | Edit an entry; for a recurring one, the amount asks "just this month" or "from now on". Delete with "Undo". | AC-4.4, 4.5 |
| `/money/income/recurring/[id]` | Member | Yes | A recurring income: change, stop (end month), delete with "Undo". | AC-4.4, 4.6 |
| `/money/bills` | Member | Yes | Every active bill: amount (or latest estimate), how often, next payment date, fixed or variable, "former member" payer. "+ Bill". | AC-3.11 |
| `/money/bills/new` | Member | Yes | Set up a bill (AC-3.1's fields, with the defaults that depend on frequency). Shows the per-month amount of a spread bill as you type. A first payment date in the past shows how many periods that adds, with "Mark them all as paid". | AC-3.1, edge cases |
| `/money/bills/[id]` | Member | Yes | The bill: its fields, the recent and next periods with their status; change ("just this one" for a chosen period, or "from now on"), stop, delete with "Undo". | AC-3.8–3.10 |
| `/money/bills/[id]/[YYYY-MM]` | Member | Yes | One period, by due month. **Fixed:** "Paid", with date and amount prefilled and changeable. **Variable:** "Enter amount", with the date paid (today) and the months it covers (prefilled). Also "Skip this one" and "just this one" changes. A period that's already confirmed shows its expense. | AC-3.3, 3.7, 3.8 |
| `/money/tags` | Member | Yes | Every tag, archived ones in their own group: rename, archive and unarchive, delete (or archive instead when it's in use). | AC-6.5–6.7 |
| `/money/tags/[id]` | Member | Yes | What the tag's expenses finally cost: in total, by category, by month, by must or nice-to-have; its expenses with their refunds. | AC-6.3, 6.4 |
| `/money/settings` | Member | Yes | Links to categories, stores and "Deleted". | — |
| `/money/settings/categories` | Member | Yes | Every category in order: add, rename, emoji, colour, hide and show, reorder, delete (asks where to move what's in it). | AC-7.1–7.5 |
| `/money/settings/stores` | Member | Yes | Rename, hide and show stores. | AC-7.6 |
| `/money/settings/deleted` | Member | Yes | Deleted money records of every kind, newest first, with who deleted them and when; "Restore" on each. | AC-1.7, 3.10, 4.5, 5.7, 6.7, 7.5 |
| `/setup/money` | Admin | Yes | "Money basics": a monthly contribution per active adult and admin, and the common bills with their suggested settings; Save or Skip. | AC-8.1–8.3 |
| `/setup/members` | Admin | (spec 002) | After Done or Skip: to `/setup/money` when finance is released and that step isn't finished, otherwise as before. | AC-8.1 |

**Rules for all new routes**

- **Forms:** every form posts to a server action. The action validates input with the finance module's Zod schemas and runs in one user transaction. Errors come back as translation keys (`FinanceError` codes, [finance-module.md](finance-module.md)), never raw database text.
- **Not found:** an id or month that isn't the caller's house, doesn't exist or isn't a due month of that bill shows "page not found". Every such case looks the same (AC-9.1).
- **Amounts** are shown with `formatMoney`; a negative "what's left" keeps its minus sign. Estimated and expected amounts always carry their chip (FR-009).
- **After a change,** the action revalidates the money pages, so the next page anyone opens shows it (AC-1.6).
