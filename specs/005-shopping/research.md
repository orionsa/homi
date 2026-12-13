# Research: Shopping lists

Decisions behind [plan.md](plan.md), checked against the code on `main` on 2026-12-12 (after spec 003, spec 006 and PR #88). The decisions of specs 001, 002, 003 and 006 still hold; this file adds only what shopping needs. No new dependency: live updates use `@supabase/supabase-js`, which is already installed (2.119.0).

Two things are new in shopping. Changes reach other phones live, which is a new way for house data to leave the server (R2). And finishing a trip writes to money, so a mistake there shows up in the month's totals (R4).

## R1. Tables: lists, regular items, trips, trip items

- **Decision:** a new `shopping` schema with four household tables: `lists`, `regular_items`, `trips` and `trip_items` (data-model.md).
  - The architecture's data model calls a round of a list a "cycle". The spec calls it a **trip**, and the screens say trip. One word is used everywhere, so the tables are `trips` and `trip_items`, and docs/architecture/data-model.md is updated in this PR.
  - **The current list** is the list's trip that isn't finished. A partial unique index allows at most one unfinished, undeleted trip per list (FR-003).
  - **Inside the house:** `trips` → `lists`, `trip_items` → `trips` and `regular_items` → `lists` use composite keys on `(house_id, id)`, as in money (decision #61).
  - **Into money:** a list's category, a trip's store and category, and its expenses are finance ids, stored as plain uuids. Finance's public functions check them, as the architecture requires for ids that cross modules.
  - **Groups** are a text column checked against the 12 keys of AC-3.3 (`produce`, `dairy`, `bakery`, `meat_fish`, `pantry`, `frozen`, `drinks`, `snacks`, `cleaning`, `personal_care`, `baby`, `other`). Their order and translated names live in code (`src/modules/shopping/groups.ts` and the messages).
- **Rationale:** four tables match the product's words and the architecture's sketch. A trip is both the current list and, once finished, a history entry, so history needs no second copy.
- **Alternatives:** keeping "cycle" (the screens and the spec say trip, and two names for one thing confuse reviews); a separate `history` table (the same data twice); a groups table (the spec fixes the list, AC-3.3).

## R2. Live updates: broadcasts from the database, on private channels

- **Decision:**
  - **What is sent:** after every insert or update of a trip or a trip item, a trigger calls `realtime.send` with a tiny message (the list's and the trip's ids, nothing else) on the topic `shopping:<house_id>`, as a **private** broadcast. Supabase delivers it only after the change commits, so a change that is rolled back is never announced.
  - **Who receives it:** a policy on `realtime.messages` lets a signed-in user receive a `shopping:<house_id>` broadcast only when `platform.is_member_of(house_id)` is true. That is the same check as every household table (AC-8.2). Nobody can send on these topics from a phone: there is no insert policy.
  - **What a phone does with it:** a small client component (`LiveRefresh`) on the list, in shopping mode and on the home screen joins the house's channel. When a message arrives for what it shows, it refreshes the screen from the server, the same way spec 006's `screen-refresh` does after an "Undo". Bursts are combined: at most one refresh every 500 ms. It also refreshes when the phone wakes, comes back online or rejoins the channel, which covers the edge case of a phone that was asleep.
  - **Sign-in for the channel:** the browser's Supabase client already reads the session from the sign-in cookies (`@supabase/ssr`'s defaults: the cookies are readable by the page). Realtime uses its access token and is told when the token is renewed.
  - **Settings:** Realtime's "Allow public access" must be off on both Supabase projects, so only private channels exist. This is one switch in each dashboard (owner action; setup guide 2.7). *(As built in T003: the local Supabase has no such setting in `config.toml`; the app and tests join private channels only, and the trigger and policy are in migration 0016.)*
  - **First task:** an integration test, run locally against Docker, subscribes as Adult A, Admin B and a signed-out client. It proves that only Adult A receives House A's message. If private broadcasts turn out not to work on the free plan or locally, the fallback is Postgres Changes on `trip_items` with the same row-level security. That would be a new decision entry, not a silent change.
- **Rationale:** no house data travels through Realtime, only "list X changed". The data itself is still read only by the server, through Kysely under row-level security, so decision #34 stays as it is: no household schema is exposed through Supabase's API. Refreshing from the server means one code path draws the list, and a phone can't show a change that wasn't saved (AC-1.7). Messages for 2–3 houses are far inside the free plan (2 million messages and 200 connections a month).
- **Alternatives:**
  - Postgres Changes on the tables (sends whole rows to the browser, needs the tables added to Realtime's publication, and row-level security runs once per change per listener);
  - polling every few seconds (a request to Vercel and the database every 2–3 s for every open list, and slower than SC-002's 3 s);
  - broadcasting from the server action through Supabase's REST endpoint (another network call per change, and a change could be announced before it commits).
- **For information:** spec 001's research (R3) and a comment in `src/lib/supabase/server.ts` say the session cookies are "HTTP-only". They aren't: `@supabase/ssr` leaves them readable by the page, and its browser client depends on that. The comment is corrected in this PR. Whether to change it is a separate decision, outside shopping. Live updates need the token in the browser either way.

## R3. Adding items: names, duplicates, suggestions

- **Decision:**
  - **Names** are trimmed, have spaces collapsed and are kept as typed. `name_key` (lowercase, single spaces) is stored next to each name and is unique per trip among undeleted items (AC-1.8) and per list among undeleted regular items (AC-3.1). When two adults add the same new name at the same moment, the database keeps one item; the second gets the existing item back, not an error.
  - **Adding an existing name** returns the existing item, and the screen opens it, so its quantity can be changed (AC-1.8).
  - **Suggestions** (AC-1.2) come from one query, run as the adult types (after 2 characters, at most every 200 ms):
    - the list's regular items, plus names on any trip of the house, matched by `name_key` containing the typed text;
    - grouped by `name_key`, ranked by how many trips used it, regular items first when equal;
    - names already on the current trip left out; at most 8.

    An index on `trip_items (house_id, name_key)` keeps this fast for years of trips.
  - **The group of a typed name** (AC-1.3) is that name's most recent group in the house, or `other`.
  - **Quantity** is free text, up to 20 characters; **note**, up to 100.
- **Rationale:** one normalisation rule in SQL and TypeScript, tested both ways, as for money's names (spec 003, R11). Ranking by use puts milk above miso without anyone ordering anything.
- **Alternatives:** full-text search (overkill for single words, and Hebrew needs no stemming here); suggestions loaded once with the page (past items grow every week, and the list would be stale).

## R4. Finishing a trip, in one transaction with money

- **Decision:** `shopping.finishTrip` runs in the request's single transaction (decision #21):
  1. It locks the trip row. A trip that's already finished is refused with `already_finished`, and the second adult is told so; nothing is created (AC-2.9, FR-009).
  2. It calls `finance.createShoppingExpenses(tx, { tripId, mustAmount, notMustAmount, categoryId, storeId, paidBy, paidOn })`. Finance creates one must expense and one nice-to-have expense, skipping an amount of 0, with source `shopping` and `source_id` = the trip, and returns their ids (AC-2.5). Finance checks the category and store as it does for any expense. A new store is created first with `finance.createStore`, in the same transaction.
  3. It marks the trip finished: store, category, both amounts, the expense ids, who and when.
  4. For a recurring list, it starts the next trip with the regular items and the carried-over items. A carried-over name that is also a regular item appears once, marked carried over (AC-2.7, SC-004). For a quick list, the unchecked items the adult chose go to the chosen recurring list's current trip, skipping names already there (AC-4.3).

  Any failure rolls everything back (FR-008).
- **The carry-over question** is the last part of the finish form, shown only when items are unchecked, all ticked. So the amounts, the store and the carry-over are saved as one change, and there is no in-between state where the trip is finished but the next list isn't started. *(Flagged for the owner: the spec's AC-2.7 reads "when it is saved, Homi lists those items". Here they're listed just before saving, on the same form.)*
- **Both amounts 0** (AC-2.6): the form asks "No cost for this trip?" before saving, and the trip is finished with no expense.
- **Dates:** `paidOn` is today in the house's time zone (`todayIn` from spec 003, R4), so a trip finished at 00:30 lands on the new day.
- **Rationale:** the architecture's rule for effects across modules: a direct call in one transaction. The row lock makes "finish twice" impossible, even from two phones at the same moment. Integration tests run two finishes in parallel.
- **Alternatives:** finishing first and creating the expenses afterwards (a failure would leave a finished trip with no expenses); a unique index on expenses' `(source, source_id, is_must)` alone (it stops duplicate expenses but not a second new list).

## R5. History reads money's current numbers

- **Decision:** history shows each trip's amounts as its expenses are now (AC-5.3). A new finance query, `listExpensesBySource(tx, "shopping", tripIds)`, returns each expense's current amount and whether it's deleted. A trip page links to `/money/expenses/<id>`. In money, an expense with source `shopping` says "came from: shopping trip" and links to `/shopping/trips/<sourceId>`. The page builds that address from the source, so finance never imports shopping (AC-2.8).
- **What the trip keeps:** the amounts as entered at finish, for "what was typed". The screens show money's current amounts, with "changed in money" when they differ, or "deleted in money".
- **Rationale:** money is the single source of truth for amounts, so history and money can never disagree.
- **Alternatives:** copying amounts into the trip only (goes stale when an expense is edited); shopping reading finance's tables (breaks the module boundary).

## R6. The Supermarket list exists in every house

- **Decision:**
  - `shopping.setUpHouseShopping(tx)` creates the Supermarket list (`is_main`, with the house's `supermarket` category, through `finance.findDefaultCategory(tx, "supermarket")`) and its first, empty trip.
  - The new-house action calls it right after `finance.setUpHouseMoney`. Migration 0014 does the same for every house that exists already (AC-3.7), as money's migration did for categories.
  - If a house deleted its Supermarket category, the list's category is empty, and the finish form asks for one (no default is invented).
  - **The main list can't be deleted:** a check and a trigger refuse it, as well as the screen. It's always first: the `is_main` list sorts before `sort_order`.
- **A category deleted in money** (edge case): money's delete-category action calls `shopping.moveListsToCategory(tx, from, to)` right after `finance.deleteCategory`, in the same transaction, so lists follow their expenses. Finance can't call shopping (shopping already uses finance), so the page's action calls both, as for removing a member (decision #60). A test checks every caller of `deleteCategory`. A hidden category keeps working for the lists that use it.
- **Rationale:** creating in the migration and on house creation means a page never writes while it's only reading, and every house is the same from the start.
- **Alternatives:** creating the list the first time someone opens Shopping (a write inside a read, and a race between two phones).

## R7. Quick lists

- **Decision:**
  - A quick list is a `lists` row with `kind = 'quick'`, no category and no regular items, and exactly one trip. Its name is optional; empty shows "Quick list" and its creation date (AC-4.1).
  - When it's finished, the list is archived (`archived_at`): it leaves Shopping and stays in history (AC-4.3, 5.4).
  - Its finish form starts on the Supermarket category, changeable.
  - Deleting an unfinished quick list is a soft delete, restorable from "Deleted" (AC-4.4).
- **Rationale:** same tables and screens as recurring lists, with two differences decided by `kind`.

## R8. "I'm going shopping"

- **Decision:**
  - Two columns on `trips`: `going_by` (a member) and `going_since`.
  - Tapping sets them and broadcasts (R2). Finishing the trip, or "Not going after all", clears them.
  - The list and the home screen show "<first name> is going shopping" to every other active adult; the shopper sees "You're going shopping" with "Not going after all" (AC-6.1, 6.2).
  - A member who is removed or leaves no longer shows: the query keeps only active members (edge case).
  - The notifications spec will add the phone notification at the same point.
- **Rationale:** a sign that is part of the trip needs no new table and disappears with it.

## R9. The "Shopping" setup step

- **Decision:**
  - `identity`'s setup steps gain `shopping`, after `money` (as spec 003 added `money`). The guided setup goes "you → members → money basics → shopping" while `shopping` is released.
  - The checklist shows the step to admins until it's done, for every house, including existing ones (AC-7.3).
  - The suggested items are a list in code, about 40 entries, each with a message key and a group. The admin's language decides the names that are saved. The plan's proposed list is in data-model.md for the owner to check.
  - Saving adds the ticked items as the Supermarket list's regular items, and to its current trip, skipping names that are already there (AC-7.2, 7.3).
- **Rationale:** the same pattern as Money basics.

## R10. Release switch and navigation

- **Decision:**
  - A new `shopping` switch (FEATURES, a migration row, off in production).
  - Shopping is shown only when **both** `shopping` and `finance` are released, because finishing a trip creates expenses. A helper `shoppingReleased()` checks both, and every page and action starts with `shoppingPage()` / `shoppingAction()`, as money does.
  - Navigation (spec 006): a "Shopping" entry after Money, and a "Shopping item" kind in quick add, at `/shopping/add` (AC-1.9, 8.4).
- **Rationale:** the same pattern as `finance`; one unit test checks every shopping page and action uses the gate.

## R11. Showing a save that failed

- **Decision:**
  - Every change is a server action. Checking an item in shopping mode shows the tick at once (React's `useOptimistic`), because it's the most frequent tap in the store. If the action fails, the tick is undone and a toast says "Not saved. Try again", with a button (AC-1.7).
  - Adding, changing and removing items wait for the server, with the button's loading state (spec 006's feedback).
  - Nothing is kept on the phone to send later (phase 1 is online only).
- **Rationale:** an instant tick is what makes shopping mode usable. Undoing it on failure means the list never shows a change that wasn't saved.

## R12. New UI components

- **Decision:** two additions to `@/ui`, each in the gallery with tests:
  - `Checkbox` gets a `size="large"` variant, at least 44 × 44 (AC-2.1);
  - `ShoppingItemRow` shows an item's name, quantity, note, "not-must" and "carried over" chips, "added by", and the large checkbox in shopping mode.

  Everything else reuses existing parts: `Combobox` for adding with suggestions, `BottomSheet`, `Select`, `AmountInput`, `SegmentedControl`, `Toast` and `EmptyState`.
- **Rationale:** the fewest new pieces (constitution VI).

## R13. Tests

- **Decision:**
  - Test names start with `005 AC-x.y` (decision #54).
  - pgTAP covers: the one-current-trip index, unique names per trip and per list, composite keys, the main list that can't be deleted, the broadcast trigger and the policy on `realtime.messages`.
  - Integration tests cover:
    - every command, isolation for every new table (SC-005), and roles (SC-006);
    - finishing twice in parallel (AC-2.9);
    - two parallel adds of the same name;
    - the expenses against the amounts (SC-003);
    - the next list's contents (SC-004);
    - live delivery to the right members only (AC-8.2).
  - End-to-end tests, at phone size in both languages, use two browser contexts for live updates (AC-1.6, 6.1).
  - The production-mode test checks that the switch hides everything (AC-8.4).
- **Rationale:** the same layers as money, plus Realtime's own test.

## R14. Seeded test data

- **Decision:** the seed gives House A a Supermarket list with about 15 regular items, a current trip with some items checked, two finished trips with their expenses in money (this month and last), a finished quick list and a "Pharmacy" list. House B gets only the Supermarket list from the migration, for isolation tests. Amounts are made up.
- **Rationale:** every quickstart scenario can be run on a preview without setting anything up.
