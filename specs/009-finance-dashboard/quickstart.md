# Quickstart: checking the dashboard and budgets by hand

The whole tour, for the release. Each task's pull request has its own "How to test".

## Change log

- 2026-12-19: Scenario 3 step 7 names the seeded refund correctly (the winter coat in Clothes, not Supermarket); scenario 2 step 8 says it's an expense, not a budget. Found in the owner's first round.

## Before you start

- **Where:**
  - a preview link;
  - or locally: run `npm run dev` after `npm run db:reset && npm run seed` (every switch is on locally).
- **Seed:** House A has budgets, 14 months of history, trips, tags, and a yearly and an every-2-months bill (research R12).
- **Two browsers:** House A's first and second adult, using the test logins from your own `.env.local`. For the isolation check, a House B login.
- **Notifications:** on in both browsers (spec 008's step), so budget alerts arrive.
- **Language and size:** do the tour once in Hebrew and once in English. Use dev tools at phone size (390 px) and on a full laptop window.

## Scenario 1: setting budgets (US1)

1. Go to Money → Settings → Budgets. You should see every category that isn't hidden, in the house's order, with its budget or "No budget". The seeded hidden category with a budget is under "Hidden categories with a budget".
2. Give Gifts ₪500 and save. Its row shows ₪500. Move the month picker on `/money` back one month: the Budgets part doesn't list Gifts there.
3. Change Gifts to ₪600. This month shows ₪600, last month still none.
4. Remove Gifts' budget, then tap "Undo" on the toast: it's back at ₪600. Remove it again, and don't undo.
5. The setup checklist and money setup show nothing about budgets.

## Scenario 2: alerts (US2)

1. As adult 1, set Pets to ₪100.
2. Add a ₪79 Pets expense: no alert.
3. Add ₪2 more (₪81): both browsers get "Pets is at 81% of its ₪100 budget", adult 1 included. Tapping it opens the dashboard on this month.
4. Add ₪30 (₪111): both get "Pets is over budget: ₪111 of ₪100".
5. Add ₪5: no third alert.
6. Refund ₪40 on the ₪79 expense (Pets drops to ₪76), then add ₪10 (₪86): no new alert, since 80% was already sent this month.
7. Set Toys to ₪50 and add a ₪60 expense at once: only the 100% alert arrives.
8. Add a ₪500 Pets **expense** dated last month (budgets themselves can't be set for past months): no alert.
9. In Profile → Notifications, turn "Budget alerts" off as adult 2 and cross a threshold in another category. Adult 2 has it in the list but gets no phone notification.
10. Set Bills to a budget below its estimated electricity. The bar passes 80%, hatched, and no alert is sent.

## Scenario 3: the dashboard (US3–US6)

1. Open Money on the current month. From the top you should see:
   - the tiles: income, expenses, what's left, and how much is estimated;
   - the pie with its list;
   - must vs. nice-to-have;
   - Budgets;
   - the trend;
   - Stores, Tags, and Upcoming large expenses;
   - then the expense list.
2. Check the numbers:
   - The tiles match the seeded month's figures in the seed's comments.
   - The pie's rows add up to the expenses.
   - Must plus nice-to-have equals the expenses.
3. Look for the hatching: the electricity estimate is hatched in the pie, in Bills' budget bar, and in this month's trend column.
4. Tap the Supermarket row under the pie: the list below shows only Supermarket expenses.
5. Move the picker to a month 13 months back. The trend shows empty months before the house's first month (no ₪0 columns), and there's no "Upcoming large expenses".
6. Check the budget bars:
   - Food out shows "Over budget" in words, with the over-budget tone.
   - Supermarket shows the warning tone.
   - On a month before Food out's change, its bar uses the old ₪800.
7. Find the seeded refund: a ₪640 "Winter coat" in Clothes, bought in the latest February before last month, with ₪200 refunded on 1 April after it. On that February, Clothes in the pie is ₪440 and the coat is marked "Refunded" in the list; April's Clothes isn't lowered by it. (Clothes has no budget, so there's no bar to check.)
8. Check Stores: Shufersal shows its trips and average per trip, and a store with a manual expense only shows its spending.
9. Check Tags: each non-archived tag shows its all-time total, and tapping one opens its page. The archived tag isn't there.
10. Check Upcoming: the yearly and every-2-months bills due in the next 3 months, "about" on the variable one, soonest first. Tapping one opens the bill. Skip one of them in the bill: it disappears from the list.
11. Pick an empty future month: "Nothing in this month yet" with "+ Expense".
12. Use VoiceOver (Mac) or a screen reader on the pie and trend: the amounts are read out. In Hebrew the trend's oldest month is on the right.
13. On a laptop window: the dashboard sits beside or above the list as the month summary did, and nothing overflows.

## Scenario 4: more charts (US9–US12)

1. **Compared with:** on the current month, the comparison lists each category against last month, largest change first. Check two of them against last month's pie. A category with nothing last month says "new". Switch to "Same month last year" and check one category again. Pick the house's first month with data: it says there's nothing to compare with.
2. **A category over time:** tap Food out's budget bar. Its page shows 12 columns, the budget line stepping from ₪800 to ₪1,000 where it changed, over-budget months marked in words, the total and the average. Tap a column: the expense list for that month and category. From the expense list's Supermarket filter, "Over time" opens Supermarket's page.
3. **A tag's page:** open the seeded trip tag. The pie, the month columns and the must/nice bar show the same amounts as the lists under them. Tap a pie row: only that category's expenses of the tag.
4. **The year:** tap "Year" on the dashboard. This year's income, expenses and what's left; check expenses against the sum of the months you can see in the columns. Pick last year: twelve full months. Tap a month column: the dashboard on that month. Tap a category: its page.
5. Read the comparison and the year view with a screen reader: every amount is read out.

## Scenario 5: Today (US7)

1. Open Today. After the bills sections there's "This month: ₪… of ₪… budgeted (…%)", with Food out and Supermarket listed under it. Tapping a line opens Money.
2. Remove every budget: the section is gone. Undo the last one: it's back.

## Scenario 6: isolation and the switch (US8)

1. Sign in as House B. Money shows an empty dashboard, Budgets shows House B's categories with no budgets, and none of House A's alerts are in its list.
2. As House B, open `/money/settings/budgets` with a House A category id in the form (dev tools): it answers "not found".
3. Production with `dashboard` off (checked by the release-gate test, and by you after the release): `/money` shows the old month summary, `/money/year` and the category pages are "page not found", tag pages have only their lists, there's no Budgets in settings, no budget section on Today, and no "Budget alerts" in personal settings.

## Undo after testing

`npm run db:reset && npm run seed` locally. On a preview, remove the budgets you added.
