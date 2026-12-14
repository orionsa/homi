# Quickstart: validating Shopping lists

How to prove this feature works, on the phase pull request's preview link, or locally with `npm run setup:local` and `npm run dev`. Each scenario lists the acceptance criteria it covers. Test logins are in the README (names and roles only); the password is the `TEST_USER_PASSWORD` setting.

**Logins used here:**
- **Admin A** and **Adult A** (Test House A), with the seeded lists and trips (research R14);
- **Admin B** (Test House B, Supermarket list only);
- **Newcomer**, for the setup step.

**Two phones** means two devices, or two browsers (one normal, one private window), signed in as Admin A and Adult A.

## Automated checks

```bash
npm run check
```

```bash
npm run test:db
```

```bash
npm run test:integration
```

```bash
npm run test:e2e
```

## Scenario 1: one shared list, live (AC-1.1–1.9)

1. On both phones, open the menu → Shopping → Supermarket. Groups are in the fixed order, with the number of items.
2. Phone 1: type "yo" and tap the "Yogurt" suggestion (a regular item not on the current list; Milk is already on it, so it isn't suggested). Phone 2 shows it within 3 seconds, without refreshing (SC-002).
3. Phone 1: type a new item "Oat milk" with quantity "2" and a note. It lands in "Other", or in its last group. Change its group.
4. Phone 2: try adding "milk" again. The existing item opens instead.
5. Remove an item, tap "Undo", remove it again.
6. Turn off the network on phone 1 and add an item: "Not saved. Try again". Turn it back on and retry.
7. From any screen, "+" → "Shopping item" adds to Supermarket; switch the list before saving.

## Scenario 2: shopping mode and finishing (AC-2.1–2.9, SC-003, SC-004)

1. Phone 1: "Shopping mode". Large checkboxes; "not-must" items marked. Check three items: they move to "In the cart", and phone 2 sees it.
2. Add an item without leaving shopping mode.
3. Nobody has tapped "I'm going shopping": neither phone shows "Finish shopping", and shopping mode says to tap it first. Phone 1: back on the list, "I'm going shopping". Phone 1 now has "Finish shopping"; phone 2 still doesn't, and its shopping mode says only Admin A can finish.
4. Phone 1: open "Finish shopping" in two tabs. The descriptions start on "קניות" and "קניות שטויות"; change the not-must one. Enter both amounts as 0 and save: an error on the must amount, nothing finished.
5. First tab: type a new store, must ₪412.30, not-must ₪58.90; untick one of the unchecked items; save. Second tab saves too: "This trip was already finished". Money has only two new expenses.
6. Money → this month: two expenses in Supermarket, paid by Admin A, today, the new store; one must ("קניות") and one nice-to-have (the description you typed), "came from: shopping trip", linking to the trip.
7. The new list has the regular items plus the carried-over items (marked), each once.

## Scenario 3: regular items and lists (AC-3.1–3.7)

1. Supermarket settings: add "Oat milk" in Dairy with quantity 2, mark "Bamba" not-must, reorder, remove one. The current list doesn't change. The next trip starts from the new items.
2. Add a "Pharmacy" list with the Health category; rename it; move it in the order; delete it and restore it from Shopping settings → Deleted. Supermarket has no "Delete".
3. As Admin B (a house that existed before shopping), open Shopping: Supermarket is there with its category.

## Scenario 4: quick lists (AC-4.1–4.4)

1. "+ Quick list" with no name: it shows "Quick list" and today's date. Add two items on phone 1 and see them on phone 2.
2. Check one and finish it: the category starts on Supermarket; pick another. Add the unchecked item to Supermarket.
3. It leaves Shopping and appears in history.
4. Create another quick list and delete it; restore it from Deleted.

## Scenario 5: history (AC-5.1–5.4)

1. History: trips newest first, from every list; date, store, who, must, not-must and total. The filter offers every list (quick lists with a finished trip too); choosing one shows its trips at once, with no "Show" button.
2. Open a trip: bought and not-bought items, links to its expenses.
3. In money, change one of its expenses and delete the other. The trip shows the new amount, "changed in money" and "deleted in money".

## Scenario 6: "I'm going shopping" (AC-6.1, 6.2)

1. Phone 1: "I'm going shopping". Phone 2's list and home screen show "Admin A is going shopping" live. Phone 1 shows "You're going shopping" and "Not going after all".
2. Tap "Not going after all": the sign disappears on phone 2. Tap it again, finish the trip: it disappears too.

## Scenario 7: the setup step (AC-7.1–7.3)

1. As Newcomer, create a house. After Money basics, "Shopping" shows suggested items by group, none ticked, in your language.
2. Tick some, add your own, change one's quantity; save. They're the regular items and on the first list.
3. Create another house and skip the step: the home screen's checklist shows "Shopping". Finish it with items that already exist: no duplicates.

## Scenario 8: only the house's adults (AC-8.1–8.4, SC-005, SC-006)

1. As Admin B, open House A's list address: not found.
2. As Admin B, open Shopping (Admin B's own) and leave it open. On phone 1, change House A's Supermarket list: Admin B's screen never changes.
3. Every change above is in House A's audit log. There's no screen for it: in the Supabase dashboard of the test project, SQL Editor → New query, run (it only reads):

   ```sql
   select a.at, a.table_name, a.action
   from platform.audit_log a
   join identity.houses h on h.id = a.house_id
   where h.name = 'Test House A' and a.at > now() - interval '1 day'
   order by a.at desc
   limit 50;
   ```

   Today's changes show as rows of `shopping.trip_items`, `shopping.trips` and `finance.expenses`.
4. In production, with `shopping` off: no Shopping in the menu, no "Shopping item" in "+", and `/shopping` is not found.
