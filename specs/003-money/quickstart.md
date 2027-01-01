# Quickstart: validating Money

How to prove this feature works, on a preview link (or locally with `npm run setup:local` and `npm run dev`). Each scenario lists the acceptance criteria it covers. Test logins are in the README (names and roles only); the password is the `TEST_USER_PASSWORD` setting.

**Logins used here:**
- spec 001's **Admin A** and **Adult A** (Test House A, with Kid A), with the seeded month of money (research R16);
- **Admin B** (Test House B, default categories only);
- spec 002's **Newcomer** (`nohouse@example.com`) for Money basics.

**"This month"** means this month in Israel time.

## Automated checks

```bash
npm run check
```

```bash
npm run test:integration
```

```bash
npm run test:e2e
```

**Expect:** all pass. `npm run check:ac` reports spec 003's criteria as covered for every ticked task.

## Scenario 1: add an expense in seconds (AC-1.1–1.9, SC-001)

1. As **Adult A** on the home screen, tap "+ Expense". **Expect:** the amount field has focus with a number keypad; "must" is selected. Type `42.5`, tap "Supermarket", Save. Time it: under 5 seconds (SC-001).
2. **Expect:** back on the home screen with a toast. Money → this month lists ₪42.50, Supermarket, your avatar, at the top; the totals went up by ₪42.50.
3. Open it. Change the amount to `40` and the payer to Admin A; Save. **Expect:** ₪40.00, Admin A's avatar.
4. Open "More details" on a new expense. Set a date last month, "cash", a description, Kid A for whom; Save. **Expect:** it shows in last month, not this one.
5. Delete the first expense. **Expect:** it's gone and the totals drop; "Undo" brings it back. Delete it again; Money settings → Deleted → Restore. **Expect:** back, unchanged.
6. Try amounts `0`, `1.234`, `-5`, `10000000`. **Expect:** each refused with a message.

## Scenario 2: the month's totals (AC-2.1–2.5, SC-002)

1. As **Admin A**, open Money on last month (seeded). **Expect:** the totals listed in the seed's comment for last month, to the agora:
   - income, expenses and what's left;
   - each category;
   - must and nice-to-have.
2. Open this month. **Expect:** the mortgage counts as "expected", electricity as "estimate". The expense total says how much is estimated or expected, and the month shows "includes estimates".
3. "By category": categories add up to the expense total; tap one. **Expect:** the list shows only that category.

## Scenario 3: recurring bills (AC-3.1–3.11)

1. Recurring bills → "+ Bill": "Gym", ₪150, Subscriptions, monthly, fixed, first payment the 1st of this month. **Expect:** this month counts ₪150 "expected", and "Bills waiting for you" shows Gym with "Paid".
2. Tap "Paid". **Expect:** a ₪150 expense from "Gym" (linked to the bill), "expected" gone. Tap "Paid" on the same period from a second browser. **Expect:** "already paid", still one expense.
3. "+ Bill": "Water", ₪180, Bills, every 2 months, variable, spread, "before". First payment the 15th of next month. **Expect:** this month shows ₪90 "estimate" for Water.
4. Electricity (seeded, waiting): "Enter amount" ₪900, months prefilled. **Expect:** each covered month becomes ₪450 real; the next estimate is ₪450 a month.
5. Gym → change amount to ₪170 "from now on" from next month. **Expect:** this month stays ₪150, next month's period says ₪170. Change one period "just this one" to ₪0.01: only that period changes.
6. Set Gym's end date to the end of this month. **Expect:** no Gym after it. Delete Water. **Expect:** gone from every month; Restore from Deleted. **Expect:** back from this month on.
7. "+ Bill" with a first payment date three months ago. **Expect:** told it adds 3 past periods, with "Mark them all as paid".

## Scenario 4: income (AC-4.1–4.8)

1. Income → "+ Income", recurring: "Salary share", ₪8,000, Adult A, from this month. **Expect:** this month's income has ₪8,000 at once.
2. Add one-off ₪500 "Bonus", household, today. **Expect:** income up by ₪500.
3. Open this month's Salary share entry, change to ₪8,500 "just this month". **Expect:** next month (after the job runs, `npm run job -- finance-income` locally) is ₪8,000 again. Change it "from now on". **Expect:** later months ₪8,500, earlier months unchanged.
4. Run the job twice, and open Money and Income a few times. **Expect:** no duplicate entries. (When a month begins, opening Money is enough for its income to show, without the job.)
5. As **Admin A**, Members → remove **Adult A** (undo afterwards with `npm run db:reset`, or rejoin with a link). **Expect:**
   - Adult A's recurring income ends with this month;
   - the bills Adult A paid show "former member" and the "Choose a new payer" card;
   - picking a payer clears the card.

## Scenario 5: refunds (AC-5.1–5.7)

1. Open last month's seeded flight. "Refund" more than its amount. **Expect:** refused, with how much can still be refunded.
2. Refund ₪1,000 today. **Expect:** last month's expenses drop by ₪1,000; this month's don't change. The expense shows paid, refunded and final cost.
3. Try lowering the flight's amount below its refunds. **Expect:** refused.
4. On the electricity expense (spread), refund ₪0.03. **Expect:** its months' final costs drop by ₪0.02 and ₪0.01, never below zero.
5. Delete the refund; restore it from Deleted. **Expect:** totals follow each step.

## Scenario 6: tags (AC-6.1–6.7)

1. On an expense, type "gree". **Expect:** "Greece 2026" suggested. Type "GREECE 2026". **Expect:** the same tag is picked, no new one.
2. Open the tag. **Expect:** its total equals the sum of its expenses' final costs (the refunded flight included), split by category, month and must.
3. Archive it. **Expect:** not suggested any more, still on its expenses, its page reachable from Tags. Try to delete it. **Expect:** offered "Archive" instead.

## Scenario 7: categories and stores (AC-7.1–7.6)

1. Money settings → Categories. **Expect:** the 14 default categories in finance.md's order, in your language. Switch your language to English. **Expect:** English names.
2. Add "Pets 🐶"; rename "Food out"; move "Supermarket" to the top; hide "Loans". **Expect:** the picker follows all four; old expenses keep "Loans".
3. Delete "Pets" while an expense uses it. **Expect:** asked where to move it; after moving, it's deleted.
4. Type a new store on an expense, then the same name in other case. **Expect:** one store.

## Scenario 8: Money basics (AC-8.1–8.4)

1. As **Newcomer**, create a house, Skip "you", Done "members". **Expect:** "Money basics": a contribution per adult and the common bills with their suggested settings.
2. Fill in your contribution and two bills, Save. **Expect:** one recurring income and two bills with those settings; the step is gone from the checklist.
3. As **Admin B** (a house from before this feature), home screen. **Expect:** "Money basics" on the checklist.

## Scenario 9: isolation, roles, audit, release (AC-9.1–9.5, SC-005, SC-006)

Automated: the integration and database tests named `003 AC-9.x`. Check they run in CI's `db-and-integration` job. By hand:

1. As **Admin B**, open the address of one of House A's expenses (copied while signed in as Admin A). **Expect:** "page not found".
2. In Supabase Studio (local), `platform.audit_log` has entries for the changes above, with the member who made them, and with no actor for the job's income entries.

Undo for every scenario: `npm run db:reset` locally. On the preview, the test database is reset by the next migrate-test run.

## Release (owner)

1. Run Scenarios 1–8 on the preview link on a phone, in Hebrew and English.
2. Turn on the `finance` switch ([release-switches runbook](../../docs/runbooks/release-switches.md)) and enter your first real month.
