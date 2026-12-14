---
description: "Tasks for spec 005 — Shopping lists"
---

# Tasks: Shopping lists

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/routes.md](contracts/routes.md), [contracts/shopping-module.md](contracts/shopping-module.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution IV). Every acceptance criterion of this spec appears in the name of at least one automated test, with the spec number first: `"005 AC-2.9 a second finish creates no expenses"` (decision #54). `npm run check:ac` requires a criterion's test once a ticked task lists it under **Covers**, and every criterion once all tasks are ticked. No manual-only exceptions are expected.

**Organization**: one task = one pull request on branch `005-shopping/<task-id>`, **into the phase branch `005-shopping/phase`** (constitution 2.2.0, "Trial: phase branches"). Phases follow the plan's build order: database, live updates, module basics and components first (no screens), then the user stories in priority order. Most stories are split into a module task (functions and integration tests) and a screens task, so each pull request stays reviewable. User Story 8 (only the house's adults) is built into every task and checked across everything in T020.

**"(… part)" in Covers**: the task builds and tests that part of the criterion; a later task finishes it. The test it adds already carries the criterion's id.

**Release switch**: every shopping page and action goes through `shoppingPage()` / `shoppingAction()` from T008 on, and links, the menu entry, the quick-add kind, the home sign and the checklist step check `shoppingReleased()`, which needs both `shopping` and `finance` (research R10, FR-019). Locally and on previews both are always on.

**Before Claude merges a task pull request** (CLAUDE.md, "Phase-branch trial"): CI is green; an independent review agent (no context; given the diff, the task block, the spec and the constitution) found nothing left unfixed, or each remaining point is explained in the pull request; and Claude ran each "How to test manually" step in a browser (a local run with the seeded test logins), wrote what it saw under the step and ticked it. Small choices go in [decisions-for-you.md](decisions-for-you.md).

**How to read a task**: the checklist line says what and where; the indented block says what must be merged first (**Blocked by**), which acceptance criteria it covers, the files, its own acceptance criteria, its tests, and the steps run before ticking the pull request's checklist.

---

## Phase 1: Setup

**Purpose**: the task list itself, on the phase branch.

- [x] T001 Write specs/005-shopping/tasks.md and start specs/005-shopping/decisions-for-you.md
  - **Blocked by**: none (the plan, PR #90, is merged; the phase branch is cut from `main`)
  - **Covers**: none
  - **Files**: specs/005-shopping/tasks.md, specs/005-shopping/decisions-for-you.md
  - **Acceptance criteria**:
    - Every one of the spec's 42 acceptance criteria is listed under **Covers** in at least one task.
    - Every task has the six parts of the block, and every task it waits for is under **Blocked by**.
    - `decisions-for-you.md` explains its format and records the choices made while writing this list.
  - **Tests**: `npm run check:ac` passes (with only this task ticked, it requires no criterion yet).
  - **How to test manually**: `npm run check:ac`: passes and reports spec 005 as checked. Read the "Dependencies and execution order" table: each task waits only for tasks above it.

---

## Phase 2: Foundational (database, live updates, module basics, components)

**Purpose**: the tables and their rules, the proof that live updates reach only the right house, the module's first functions, the finance additions, and the two UI pieces. No screens; nothing visible in production.

**Independent test**: `npm run test:db && npm run test:integration && npm run test:unit` pass, including the new `005 AC-…` tests.

- [x] T002 Add the shopping schema, its rules, the setup step and the `shopping` switch in supabase/migrations/0014_shopping.sql
  - **Blocked by**: T001
  - **Covers**: AC-3.7 (database part), AC-8.1 (database part), AC-8.3 (database part)
  - **As built**: `name_key` is a generated column (`lower(name)`) instead of a trigger, with the same result. `shopping.add_main_list(house, category)` takes money's Supermarket category as an argument, so shopping's SQL never reads finance's tables; the migration, the seed and (from T004) `setUpHouseShopping` pass it in. Receipt amounts and quantities are domains (`shopping.receipt_amount`, `shopping.quantity`). A finished trip also keeps its list and "going" fields unchanged. tests/integration/release.test.ts checks that every switch in `FEATURES` has its row. **After the review**, migration 0015_shopping_rules.sql (0014 was already applied to homi-test, so it can't be edited): adding or changing an item waits for a finish in progress and is then refused (tests/integration/shopping-rules.test.ts, two connections); a finished trip can't have someone still going; a list's kind and "Supermarket" never change (so Supermarket can't be deleted in two steps); regular items only on recurring lists; quantity and note limits count every character; two first calls to `add_main_list` add one list. The live-update migration becomes 0016. The migration's step for existing houses can't run in CI, whose database starts empty: it was checked locally by applying 0014 to a database at 0013 with three houses (one with a Supermarket category, one whose Supermarket category was deleted, one deleted house).
  - **Files**: supabase/migrations/0014_shopping.sql, supabase/tests/shopping.test.sql, src/lib/db/types.ts (regenerated with `npm run db:types`), src/lib/release.ts (`FEATURES` gains `shopping`) and its test, src/modules/identity/schemas.ts (`setupStepSchema` accepts `shopping`) and its test, scripts/seed.ts (both test houses get their Supermarket list through `shopping.add_main_list`, after the categories) and tests/integration/seed.test.ts, tests/integration/isolation.test.ts (every shopping table), tests/integration/fixtures.ts (clean-up of shopping rows; one row in every shopping table for isolation), docs/architecture/data-model.md (change log, only if anything differs from PR #90), docs/architecture/architecture.md (change log)
  - **Acceptance criteria**:
    - Schema `shopping` with the four tables of [data-model.md](data-model.md), each through `platform.enable_household_table`, each with `unique (house_id, id)`.
    - Field rules exactly as in data-model.md: `lists.kind`, `lists.is_main`, `lists.name`, `lists.category_id`, `lists.sort_order`, `lists.archived_at`; `regular_items.list_id`, `regular_items.name`, `regular_items.group_key`, `regular_items.default_quantity`, `regular_items.is_not_must`, `regular_items.sort_order`; `trips.list_id`, `trips.started_at`, `trips.finished_at`, `trips.finished_by`, `trips.store_id`, `trips.category_id`, `trips.must_amount`, `trips.not_must_amount`, `trips.must_expense_id`, `trips.not_must_expense_id`, `trips.going_by`, `trips.going_since`; `trip_items.trip_id`, `trip_items.name`, `trip_items.group_key`, `trip_items.quantity`, `trip_items.note`, `trip_items.is_not_must`, `trip_items.regular_item_id`, `trip_items.carried_over`, `trip_items.checked_at`, `trip_items.checked_by`.
    - `name_key` columns set by one trigger from the name (data-model.md, "Names"; research R3), with the unique indexes: lists per house among undeleted, unarchived; regular items per list and trip items per trip among undeleted. The `(house_id, name_key)` index on `trip_items`.
    - The partial unique indexes: one main list per house; one unfinished, undeleted trip per list. The trigger that refuses changes to a finished trip's finish fields and to a finished trip's items; the check that refuses deleting the main list; the all-or-none check on the finish fields (data-model.md, `shopping.trips` "Rules").
    - Composite foreign keys on `(house_id, id)` for `trips` → `lists`, `trip_items` → `trips`, `regular_items` → `lists`, `trip_items.regular_item_id` → `regular_items`, and for members (`finished_by`, `going_by`, `checked_by`).
    - `identity.setup_steps.step` accepts `shopping`; `platform.release_switches` row `shopping`, off.
    - `shopping.add_main_list(house)` (not security definer, like `finance.add_default_categories`): the house's Supermarket list (`is_main`, the house's `supermarket` category if it has one, else null) and its first, empty trip; calling it twice adds nothing. The migration runs it for every existing house, and the seed for both test houses (the seed creates them after the migrations run).
    - The `shopping` schema stays off Supabase's REST API (decision #34).
  - **Tests**: pgTAP (supabase/tests/shopping.test.sql): each check constraint; each composite key refuses a row pointing into the other house, named "005 AC-8.1 …"; one current trip per list; unique names ignoring case and spaces; a finished trip and its items can't be changed; the main list can't be deleted; every change writes the audit log, "005 AC-8.3 a shopping change is in the audit log"; existing houses got their Supermarket list and trip, "005 AC-3.7 every existing house has a Supermarket list with a current trip". Integration "005 AC-8.1 a member of House A can't read or change House B's shopping" over every shopping table (read, insert, update, soft delete). The convention test passes for every new table.
  - **How to test manually**: `npm run db:reset && npm run test:db`: passes. Supabase Studio (local): each test house has one Supermarket list with one trip; the switch `shopping` is off.

- [x] T003 Announce list changes on private Realtime channels and prove only the house receives them
  - **Blocked by**: T002; **owner action before merging**: Realtime's "Allow public access" turned off on homi-test and production (plan, "Owner actions")
  - **Covers**: AC-8.2
  - **Files**: supabase/migrations/0016_shopping_realtime.sql (the `shopping.announce_change` trigger and the policy on `realtime.messages`), supabase/config.toml (no public Realtime channels locally), supabase/tests/shopping.test.sql, src/lib/supabase/browser.ts (Realtime uses the session's access token and is told when it's renewed), tests/integration/realtime.test.ts, docs/runbooks/accounts-setup.md (the Realtime switch, both projects), docs/architecture/architecture.md (change log), docs/architecture/decisions.md only if the fallback is needed (research R2), specs/005-shopping/data-model.md and plan.md (a note: the trigger and policy are in 0016, not 0014)
  - **Acceptance criteria**:
    - Data-model.md, "Live updates": after an insert or update of a trip or a trip item, `realtime.send({ list_id, trip_id }, 'changed', 'shopping:' || house_id, true)`; nothing else in the payload.
    - A signed-in member receives `shopping:<house>` broadcasts only when `platform.is_member_of` that house; no insert policy, so nobody can send from a phone.
    - A change that is rolled back is never announced.
    - If private broadcasts don't work locally or on the free plan: **stop and ask** before falling back to Postgres Changes (research R2).
    - A member removed while their phone is subscribed stops receiving the house's messages. If Realtime keeps delivering until the token is renewed: **stop and ask** (it touches security and other houses), don't decide it alone.
  - **Tests**: pgTAP: the trigger and the policy exist; integration (local Docker Realtime) "005 AC-8.2 only House A's members receive House A's list changes": Adult A receives, Admin B and a signed-out client receive nothing within the wait; a rolled-back change sends nothing; a member subscribed, then removed, receives the next change no more.
  - **How to test manually**: `npm run test:integration -- realtime`: passes. Read the new section of the setup guide: the Realtime switch is where it says, on both projects.
  - **As built**: the policy calls `shopping.may_receive(topic)`, which refuses a malformed topic instead of failing on the cast. Realtime adds its own `id` to the payload. `supabase/config.toml` has no public-access setting for the local Supabase; the tests join private channels as the app will, and show that a public channel of the same name hears nothing. `browser.ts` needed only a comment: supabase-js already gives Realtime the token and each renewed one. **Measured:** a member removed while listening keeps hearing "list X changed" (ids only) until their sign-in is renewed, then Realtime closes their channel. The owner accepted that gap (decision #71); the test proves renewal cuts them off.

- [x] T004 Start the shopping module: groups, names, errors, the Supermarket list for new houses
  - **Blocked by**: T002
  - **Covers**: AC-3.3 (rule part), AC-3.7
  - **As built**: the error codes are written with dashes (`not-found`, `name-taken`, `already-finished`, `nothing-checked`, `main-list`, `not-current`), like finance's, plus `not-allowed` (no active member, as finance's `requireMember`) and `invalid` (a database check); a second finish of the same trip becomes `already-finished` and a change to an item of a trip finished meanwhile `not-current`; a reference into another house (or to a row that's gone) `not-found`; only the checks on typed values become `invalid`, and every other check (fields set together, a list's kind) is left to fail loudly as a bug. The name rule also treats U+0085 and U+001C–U+001F as spaces, as the database does; a test runs normalised names with unusual spaces through the database's own check. contracts/shopping-module.md lists the codes as built. `findDefaultCategory` returns the category's id. tests/e2e/fixtures.ts also removes shopping rows when it removes a test house, since houses made in the app now have them. The name rule is checked against the database's generated `name_key` on real rows, with Hebrew, accented and German names. No change to the boundaries configuration was needed.
  - **Files**: src/modules/shopping/{index.ts,errors.ts (+ test),schemas.ts (+ test),groups.ts (+ test),names.ts (+ test),current.ts (`requireMember`: the caller's house, or `not_found`, as finance/current.ts)}, commands/setUpHouseShopping.ts (calls `shopping.add_main_list` from T002), src/modules/finance/queries/findDefaultCategory.ts and src/modules/finance/index.ts, src/app/new-house/actions.ts (`shopping.setUpHouseShopping` right after `finance.setUpHouseMoney`, same transaction), messages/he.json, messages/en.json (the 12 group names; the `ShoppingError` messages; the Supermarket list's name), tests/integration/shopping-lists.test.ts, tests/integration/fixtures.ts, docs/architecture/architecture.md (module structure: shopping's first code, change log), scripts/check-boundaries config if the new module needs listing
  - **Acceptance criteria**:
    - `ShoppingError` with the codes of [contracts/shopping-module.md](contracts/shopping-module.md), each with a translated message.
    - `groups.ts`: the 12 keys of research R1 in AC-3.3's order, each with a message key.
    - `names.ts`: `normalizeName` (trimmed, inner spaces collapsed, kept as typed) and `nameKey` (lowercase, single spaces), matching the database trigger of T002.
    - `schemas.ts`: Zod pieces with the limits of `data-model.md` `lists.name`, `regular_items.name`, `trip_items.name`, `trip_items.quantity`, `regular_items.default_quantity`, `trip_items.note`, `trip_items.group_key`.
    - `requireMember` as in finance: the caller's house, or `not_found` with no active member.
    - `finance.findDefaultCategory(tx, key)`: the house's undeleted category with that default key, or null.
    - A house created through the app gets its Supermarket list (with the `supermarket` category) and first trip in the same transaction; calling it twice adds nothing.
  - **Tests**: unit "005 AC-3.3 groups come in the fixed order, each translated" (every key has a Hebrew and an English name); `nameKey` table (case, spaces, Hebrew); the SQL and TypeScript rules agree on a shared table (integration). Integration "005 AC-3.7 a new house gets a Supermarket list with its category and a current list", calling it twice adds nothing, a house without a Supermarket category gets a list with no category.
  - **How to test manually**: `npm run test:integration -- shopping-lists`: passes. Read the 12 Hebrew group names in messages/he.json: they're the words you'd use.

- [x] T005 [P] Add the trip expenses and their current state to the finance module
  - **Blocked by**: T001
  - **Covers**: AC-2.5 (money part), AC-5.3 (query part)
  - **As built**: amounts come in as agorot (the shopping module reads what was typed with `parseShekels`); the payer is checked as an active adult like any payer. `listExpensesBySource` takes up to 500 source ids and returns them by source id, must before nice-to-have. A trip that already has expenses (deleted ones included) is refused with the new code `already-recorded`, a second guard behind finishTrip's lock. The schema also gains `EXPENSE_SOURCES` and `expenseSourceSchema` (the expense page now uses that list).
  - **Files**: src/modules/finance/commands/createShoppingExpenses.ts, src/modules/finance/queries/listExpensesBySource.ts, src/modules/finance/index.ts, src/modules/finance/schemas.ts, tests/integration/finance-shopping.test.ts, docs/architecture/architecture.md (change log)
  - **Acceptance criteria**:
    - As in [contracts/shopping-module.md](contracts/shopping-module.md), "Finance additions": `createShoppingExpenses` creates one must expense for the must amount and one nice-to-have expense for the not-must amount, skipping an amount of 0; category, store, payer and date as given; source `shopping`, `source_id` the trip; the month rows through `expense-months.ts` like any expense; returns both ids (null for 0).
    - Finance checks the category, store and payer as for any expense (another house's ids are refused).
    - `listExpensesBySource(tx, "shopping", ids)`: id, source id, must or not, current amount, deleted or not, for the caller's house only.
  - **Tests**: integration "005 AC-2.5 a trip's amounts become a must and a nice-to-have expense, source shopping" (both, one 0, the maximum), "005 AC-5.3 expenses by source show their current amount and deleted state" (after an edit and a delete); a category or store of another house is refused.
  - **How to test manually**: `npm run test:integration -- finance-shopping`: passes.

- [x] T006 Add items to the shopping module: lists, the current trip, suggestions, add, change, remove, check
  - **Blocked by**: T004
  - **Covers**: AC-1.1 (module part), AC-1.2 (module part), AC-1.3 (module part), AC-1.4 (module part), AC-1.5 (module part), AC-1.8 (module part), AC-2.2 (module part)
  - **Files**: src/modules/shopping/queries/{listLists,getCurrentTrip,suggestItems}.ts, src/modules/shopping/commands/{addItem,updateItem,removeItem,setChecked}.ts, src/modules/shopping/index.ts, schemas.ts, tests/integration/shopping-items.test.ts
  - **Acceptance criteria**:
    - As in [contracts/shopping-module.md](contracts/shopping-module.md) for these names; Zod checks per `data-model.md` `trip_items.name`, `trip_items.quantity`, `trip_items.note`, `trip_items.group_key`.
    - `listLists`: recurring lists (main first, then `sort_order`) and open quick lists, each with its current trip and number of items. `getCurrentTrip`: items grouped in AC-3.3's order, with "added by" and "checked by" labels from `identity.getMemberLabels` (former and deleted members as in the edge cases).
    - `suggestItems` as in research R3: from 2 characters, the list's regular items and the house's past items matching by `name_key`, most used first, regular first when equal, leaving out names on the current trip, at most 8.
    - `addItem`: with a regular item, its group, default quantity and not-must; a typed name gets its last group in the house, or `other`; an existing name returns `{ existing: true }` with that item, also when two adds race.
    - `removeItem` / `restoreItem`: soft delete and undo; a regular item stays a regular item. `setChecked` sets or clears `checked_at` and `checked_by` together.
    - Everything refuses a finished trip (`not_current`).
  - **Tests**: integration "005 AC-1.1 lists come main first, each with its item count", "005 AC-1.2 suggestions rank by use and leave out items already on the list", "005 AC-1.3 a typed name gets its last group or Other", "005 AC-1.4 quantity and note are saved within their limits", "005 AC-1.5 removing a regular item from the list keeps it regular, and undo brings it back", "005 AC-1.8 adding a name already on the list returns the existing item" (also two adds in parallel: one item), "005 AC-2.2 checking records who and when, unchecking clears both"; a finished trip refuses every change.
  - **How to test manually**: `npm run test:integration -- shopping-items`: passes.
  - **As built**: also `src/modules/shopping/items.ts` (the item shape and the "current trip" and lock checks the commands share). `getCurrentTrip` and `suggestItems` take the list id as `unknown`; a malformed id is `not-found` there, `invalid` (Zod) in commands. Inside a group, items come in the order added; when two adults check an item, the later check wins; with a regular item, the name and group given are not used and a quantity of "" means none; `updateItem` with nothing to change returns the item; `restoreItem` after the same name was re-added is `name-taken` (decisions-for-you.md). Bad input throws Zod's error, which actions turn into `invalid`, as in money.

- [x] T007 [P] Add the large Checkbox and ShoppingItemRow to src/ui/components/
  - **Blocked by**: T001
  - **Covers**: AC-2.1 (component part)
  - **Files**: src/ui/components/Checkbox.tsx (`size="large"`) and Checkbox.test.tsx, src/ui/components/ShoppingItemRow.tsx (+ ShoppingItemRow.test.tsx), src/ui/index.ts, src/app/dev/ui/sections/ShoppingSection.tsx (gallery), messages/*.json, tests/e2e/gallery.spec.ts, docs/architecture/ui-components.md (components table, change log)
  - **Acceptance criteria** (research R12):
    - **Checkbox `size="large"`**: at least 44 × 44 points, the same accessible name and keyboard behaviour as the normal size.
    - **ShoppingItemRow**: name, quantity, note, "not-must" and "carried over" chips, "added by"; in shopping mode, the large checkbox; a button that opens the item.
    - Mirrored right-to-left, in the gallery in every state (light and dark), passing the axe check.
  - **Tests**: unit "005 AC-2.1 the large checkbox is at least 44 by 44" and the row's chips have accessible names; the gallery's size and axe checks over the new entries.
  - **How to test manually**: `/dev/ui?lang=he` and `?lang=en&theme=dark`: the checkbox and the row look right and mirror correctly.
  - **As built**: Checkbox already had the large size (`size="lg"`, 56 × 56, spec 001), so it gained the AC-2.1 test and two props, `userText` and `describedBy`, not a new size. `ShoppingItemRow` takes translated labels (like MoneyRow); its words are in `shopping.item`. In shopping mode a pencil button opens the item (`Pencil` added to the icons). The gallery section is in `ShoppingSection.tsx`, after Select.

**Checkpoint**: the database, live updates, the module basics and the components are ready; nothing visible yet.

---

## Phase 3: User Story 1 — One shared list that updates live (P1) 🎯 MVP

**Goal**: adults see the house's lists, add, change and remove items, and see each other's changes live.

**Independent test**: quickstart Scenario 1.

- [x] T008 [US1] Build Shopping, the list page, the add field and the item sheet in src/app/(app)/(shell)/shopping/
  - **Blocked by**: T006, T007
  - **As built**: the list page's pieces are `ListView.tsx` (add field, groups, rows), `ItemSheet.tsx`, `shown.ts` (their shared types), `not-saved.ts` (the "Not saved" toast with "Try again") and `actions.ts`; Shopping's cards are `ListCard.tsx`, with the list's shown name from `list-name.ts`. `Combobox` gained `onTextChange`, `keepTypedOnBlur` and `createFirst` (docs/architecture/ui-components.md), so Enter adds what was typed (an exact match of a suggestion is that suggestion), and `maxSuggestions` (8 here, research R3). Each button keeps its loading state until the screen shows the change (`refreshScreen`); "Try again" only when the server didn't answer. The menu entry can ask for several switches (`feature: ["shopping", "finance"]`). The shell e2e tests that list the menu (tests/e2e/shell/navigation.spec.ts) gained Shopping. tests/e2e/fixtures.ts gained `addShoppingTo` (the Supermarket list with items and regular items) and `tripItemsOf`; each test has a house of its own, removed with its admin.
  - **Covers**: AC-1.1, AC-1.2, AC-1.3, AC-1.4, AC-1.5, AC-1.7 (adding, changing and removing part), AC-1.8, AC-3.3, AC-8.4 (screens part)
  - **Files**: src/app/(app)/(shell)/shopping/shopping-server.ts (`shoppingReleased()`, `shoppingPage()`, `shoppingAction()`, `revalidateShopping()`, `shoppingErrorOf()`), shopping/page.tsx, shopping/lists/[id]/ (page, add field, item sheet, actions), shopping/release-gate.test.ts, src/app/(app)/(shell)/navigation.ts (Shopping after Money, when released) and navigation.test.ts, messages/*.json, tests/e2e/shopping-list.spec.ts, tests/e2e/shell/shopping.spec.ts (the menu entry and the list page at computer size, constitution 2.1.0; desktop projects run only `tests/e2e/shell/`), tests/e2e/fixtures.ts (a house with a few items, removed afterwards)
  - **Acceptance criteria**:
    - Routes `/shopping` and `/shopping/lists/[id]` as in [contracts/routes.md](contracts/routes.md) (without the shopping-mode, going and finish buttons, which come in T012, T018 and T013).
    - The add field is the `Combobox` with `suggestItems`; one tap on a suggestion adds it; Enter adds a typed name; an existing name opens that item's sheet.
    - The item sheet (`BottomSheet`) changes quantity, note and group, and removes; removing shows a toast with "Undo".
    - Adding, changing, removing and undoing wait for the server with the button's loading state; a failure says "Not saved. Try again" and the list doesn't change (research R11).
    - Every page and action goes through the gate; the menu shows Shopping only when released.
  - **Tests**: e2e on both phone profiles, Hebrew and English: "005 AC-1.1 Shopping lists Supermarket first and the list groups its items", "005 AC-1.2 a suggestion adds an item in one tap", "005 AC-1.3 a new typed item lands in Other and its group can change", "005 AC-1.4 quantity and note show on the item", "005 AC-1.5 undo brings a removed item back", "005 AC-1.7 an add, change, remove or undo that fails says it wasn't saved" (the action's request blocked), "005 AC-1.8 adding the same name opens the existing item", "005 AC-3.3 groups show in the fixed order"; e2e in tests/e2e/shell/ (phone and computer size) "005 AC-1.1 Shopping is in the menu after Money and opens the list"; unit "005 AC-8.4 shopping pages and actions answer page not found when shopping or finance is off in production" (release-gate test over every file).
  - **How to test manually**: quickstart Scenario 1, steps 1, 3, 4, 5 and 6 (with one browser; the live part is T009).

- [x] T009 [US1] Refresh the list live when it changes on another phone
  - **Blocked by**: T003, T008
  - **As built**: the parts that need no browser (which messages count, combining bursts, not refreshing offline) are in shopping/live-refresh.ts, and the shared channel per house in shopping/house-channels.ts, each tested on their own; `LiveRefresh.tsx` opens the channel (sign-in token first) and listens for waking and coming back online. Every join refreshes, the first too. The e2e tests (tests/e2e/shopping-live.spec.ts) cover adding, changing and removing on one phone and the other way round, the list counts on Shopping and a list reached by tapping (no page load), the first join accepted, a phone that was offline, and a third phone in another house whose screen never refreshes. **Checking** an item is left to T012's shopping-mode tests: the list page doesn't show ticks yet, and the same message is sent for every change. CI's e2e job starts Realtime (.github/workflows/ci.yml).
  - **Covers**: AC-1.6
  - **Files**: src/app/(app)/(shell)/shopping/LiveRefresh.tsx (+ test), shopping/page.tsx and shopping/lists/[id]/page.tsx (use it), tests/e2e/shopping-live.spec.ts, docs/architecture/architecture.md (change log)
  - **Acceptance criteria** (research R2):
    - `LiveRefresh` joins `shopping:<house>` as a private channel and refreshes the screen when a message is for the list it shows (any list on `/shopping`), at most once every 500 ms.
    - It also refreshes when the phone wakes, comes back online or rejoins the channel, and leaves the channel when the screen closes.
  - **Tests**: unit: bursts are combined, messages for other lists are ignored; e2e with two browser contexts "005 AC-1.6 an item added on one phone shows on the other without refreshing" (add, change and remove; checking is in T012's "005 AC-1.6 …" shopping-mode test), and a House B context sees nothing change.
  - **How to test manually**: quickstart Scenario 1, step 2 (two browsers, one in a private window): the change shows within 3 seconds.

- [x] T010 [US1] Add "Shopping item" to "+" at /shopping/add
  - **Blocked by**: T008
  - **As built**: no new actions file: the page reuses the list page's actions, and its add field is the list page's, moved into `lists/[id]/AddItemField.tsx` and used by both (`shopping/add/QuickAddItem.tsx` keys it by list, so each list gets its own suggestions). A name already on the list isn't added twice: the list opens with that item's sheet showing (`/shopping/lists/<id>?existing=<item id>`, AC-1.8). After a quick add the field takes no second add while leaving; if the list was finished meanwhile, the screen is drawn again so the next add goes to its new current list. With two kinds released, "+" opens a menu, so the spec 006 tests that went straight to the expense (tests/e2e/shell/quick-add.spec.ts, shell/navigation.spec.ts, money-expenses.spec.ts) now choose "Expense" from it (`quickAdd` in tests/e2e/helpers.ts). The kinds are listed in specs/006-app-shell/contracts/navigation.md.
  - **Covers**: AC-1.9
  - **Files**: src/app/(app)/(shell)/shopping/add/ (page, form, action), src/app/(app)/(shell)/navigation.ts (`QUICK_ADD_ENTRIES` gains "Shopping item", when released) and navigation.test.ts, messages/*.json, tests/e2e/shopping-add.spec.ts
  - **Acceptance criteria**:
    - `/shopping/add?list=&back=` as in [contracts/routes.md](contracts/routes.md): the add field for the Supermarket list (or the one given), a list picker, the same suggestions; after adding, back to where you came from (`?back=`, same-site only) with a toast.
    - With only one quick-add kind released, "+" opens it straight away (spec 006, AC-1.6).
  - **Tests**: e2e "005 AC-1.9 plus adds a shopping item to Supermarket, or to the list picked"; unit: the kind is listed only when released.
  - **How to test manually**: quickstart Scenario 1, step 7.

**Checkpoint**: the shared live list works end to end on the preview (MVP).

---

## Phase 4: User Story 2 — Shop, then finish the trip and log it as expenses (P1)

**Goal**: shopping mode, and "Finish shopping" that creates the expenses and starts the next list in one change.

**Independent test**: quickstart Scenario 2.

- [x] T011 [US2] Add finishing a trip to the shopping module
  - **Blocked by**: T005, T006
  - **Covers**: AC-2.5 (module part), AC-2.6 (module part), AC-2.7 (module part), AC-2.9 (module part)
  - **Files**: src/modules/shopping/commands/finishTrip.ts, src/modules/shopping/commands/next-trip.ts (starts a trip from regular items and carried-over items, the one place that does), src/modules/shopping/index.ts, schemas.ts, tests/integration/shopping-finish.test.ts, tests/integration/shopping-finish-race.test.ts
  - **Acceptance criteria** (research R4):
    - `finishTrip(tx, input)` locks the trip; a finished trip is refused with `already_finished`; no checked item is refused with `nothing_checked`.
    - Amounts through `parseShekels`, 0 allowed, as in `data-model.md` `trips.must_amount` and `trips.not_must_amount`; a new store is created with `finance.createStore` first.
    - It calls `finance.createShoppingExpenses` with the list's category, the caller as payer and `todayIn` the house's time zone; then sets the finish fields of `trips` (`finished_at`, `finished_by`, `store_id`, `category_id`, both amounts, both expense ids) and clears `going_by`, `going_since`.
    - For a recurring list, it starts the next trip with all regular items plus the chosen carried-over items, each name once, carried-over ones marked (`trip_items.carried_over`).
    - Both amounts 0 creates no expense (the screen asks first, T013).
    - Any failure rolls everything back.
  - **Tests**: integration "005 AC-2.5 finishing creates the expenses, archives the trip and starts the next list in one change" (and a forced failure leaves nothing changed), "005 AC-2.6 a trip with no cost creates no expense", "005 AC-2.7 the next list is the regular items plus the carried-over ones, each once" (SC-004), "005 AC-2.9 two finishes at the same moment create one set of expenses" (parallel, SC-003); an `addItem` or `setChecked` at the same moment as `finishTrip` is refused with `not_current` (T002's database guard, through the module); a trip finished at 00:30 Israel time gets the new day.
  - **How to test manually**: `npm run test:integration -- shopping-finish`: passes.
  - **As built**: `finishTrip` returns `{ mustExpenseId, notMustExpenseId, nextTripId }`. The amounts are typed text or agorot (`receiptAmountSchema` in schemas.ts: `parseShekels`, with 0 allowed). A recurring list always uses its own category; `categoryId` is used only by a list without one (a quick list in T016, or a house with no Supermarket category), and with neither the finish is `invalid`. Finance's refusals become shopping's: `already-recorded` → `already-finished`, another house's category → `not-found`, another house's store → `invalid` (as for any expense), a caller who isn't an active adult → `not-allowed`. Carry-over ids that aren't unchecked items of the trip are skipped. In the next trip, a carried-over item that is also a regular item (it came from one still on the list, or has its name) keeps the carried-over quantity and note, is linked to the regular item and takes its current name, so a regular item renamed mid-trip is there once. `newStoreName` is checked with money's `storeNameSchema`. A quick list starts no next trip (T016 archives it). Tests: tests/integration/shopping-finish.test.ts (the forced failure is a trigger made for that test only) and shopping-finish-race.test.ts.

- [x] T012 [US2] Build shopping mode at /shopping/lists/[id]/shop
  - **Blocked by**: T009
  - **Covers**: AC-2.1, AC-2.2, AC-2.3, AC-1.7 (checking part)
  - **Files**: src/app/(app)/(shell)/shopping/lists/[id]/shop/ (page, list, actions), shopping/lists/[id]/page.tsx ("Shopping mode" button), messages/*.json, tests/e2e/shopping-mode.spec.ts
  - **Acceptance criteria**:
    - As in [contracts/routes.md](contracts/routes.md): large checkboxes by group in AC-3.3's order, "not-must" marked, "In the cart" below; the add field; live through `LiveRefresh`.
    - Checking shows at once (`useOptimistic`); if the action fails, the tick is undone and a toast says "Not saved. Try again" with a button (research R11).
  - **Tests**: e2e "005 AC-2.1 shopping mode shows large checkboxes by group with not-must marked", "005 AC-2.2 a checked item moves into the cart and back, and the other phone sees it", "005 AC-2.3 an item can be added in shopping mode", "005 AC-1.7 a check that fails is undone and says so".
  - **How to test manually**: quickstart Scenario 2, steps 1 and 2.
  - **As built**: the page is `shop/page.tsx` with its client part `shop/ShopView.tsx`; the check action `setCheckedAction` sits with the list's other actions in `lists/[id]/actions.ts` (no `shop/actions.ts`). The list page and shopping mode load the list through one helper, `lists/[id]/load.ts`. A tick shows at once with `useOptimistic` and is saved by the action, whose answer brings the screen's new data (`revalidatePath`), so the tick stays without a separate refresh. Groups whose items are all in the cart are hidden; "In the cart (n)" lists checked items in the groups' order. The e2e fixture `addShoppingTo` can now seed not-must and checked items, and `checkedItemsOf` reads who checked what. "Finish shopping" comes in T013. After the independent review: the keyboard focus follows a tick to the next item of the part it left (else the cart's heading, whose count is announced); a refused tick redraws the screen; a late "Try again" does nothing if the item is already that way; the list page marks checked items "In the cart" (a new `inCartLabel` on `ShoppingItemRow`, in the gallery), so a check shows there too (AC-1.6). `firstJoin` moved from shopping-live.spec.ts into tests/e2e/helpers.ts.

- [x] T013 [US2] Build the finish form and the expense's link back to its trip
  - **Blocked by**: T011, T012
  - **Covers**: AC-2.4, AC-2.5, AC-2.6, AC-2.7, AC-2.8, AC-2.9
  - **Files**: src/app/(app)/(shell)/shopping/lists/[id]/finish/ (page, form, action), shopping/lists/[id]/page.tsx and shop/page.tsx ("Finish shopping" when something is checked), src/app/(app)/(shell)/money/expenses/[id]/page.tsx ("came from: shopping trip" with a link to `/shopping/trips/<sourceId>`, only while shopping is released), messages/*.json, tests/e2e/shopping-finish.spec.ts
  - **Acceptance criteria**:
    - The form as in [contracts/routes.md](contracts/routes.md): store (Combobox of visible stores, or a new one), must and not-must `AmountInput`s, the list's category (a choice when the list has none), "Paid by you, today"; then, when items are unchecked, the carry-over list, all ticked (flagged point 1 in the plan).
    - Both amounts 0 asks "No cost for this trip?" first.
    - Already finished: a message and a link to the new list.
    - After saving: to the new list with a toast.
    - The trip link on the expense page shows only while shopping is released; finance doesn't import shopping (the page builds the address).
  - **Tests**: e2e "005 AC-2.4 the finish form asks for store and both amounts and shows category, payer and today", "005 AC-2.5 finishing shows two expenses in money", "005 AC-2.6 no cost asks to confirm and creates no expense", "005 AC-2.7 unticked items are left off the next list", "005 AC-2.8 a trip's expense says it came from a shopping trip and links to it", "005 AC-2.9 the second phone is told the trip was already finished".
  - **How to test manually**: quickstart Scenario 2, steps 3–7 (the trip link from money opens history only after T017; until then it's "page not found", noted in the pull request).
  - **As built**: `finish/page.tsx`, `finish/FinishForm.tsx` and `finish/actions.ts` (`finishTripAction`, which revalidates shopping and money). The form sends both amounts as whole agorot, read by `AmountInput`, which gains `allowZero` (in the gallery). With nothing checked the page says to tick what was bought first. "Finish shopping" shows on the list page and in shopping mode once something is checked (`hasChecked` in load.ts). The expense page links "From a shopping trip" to `/shopping/trips/<sourceId>` while the `shopping` switch is on. New e2e fixtures: `currentTripOf`, `tripExpensesOf`, `isFinished`. Until T017 adds the trip page, Next keeps fetching that link's missing page ahead of a tap, so the AC-2.8 test waits for the link, not for a quiet network. After the independent review: the store and amount fields show what's missing on "Finish" and the first one to fix gets the focus (`AmountInput` gains `showError`; `Combobox` gains `error` and `id`); a hidden category is still the list's (only visible ones are offered as a choice); the form refreshes live, so an item added meanwhile is offered ticked (the form sends what's still ticked from the items it shows) and a trip finished elsewhere shows "already finished" without a tap, with the focus on that message; "Try again" re-sends the form as it is now, and after a lost answer an "already finished" says to check money. A source-level test checks the money link is guarded by the `shopping` switch and that no money screen imports shopping. New e2e fixtures: `addTripItem`, `setListCategory`.

**Checkpoint**: a full trip works end to end: list, shopping mode, finish, expenses in money.

---

## Phase 5: User Story 3 — Regular items and the house's recurring lists (P2)

**Goal**: adults edit regular items and add, rename, reorder, delete and restore recurring lists.

**Independent test**: quickstart Scenario 3.

- [x] T014 [US3] Add lists and regular items to the shopping module, and lists that follow a deleted category
  - **Blocked by**: T011
  - **Covers**: AC-3.1 (module part), AC-3.2 (module part), AC-3.4 (module part), AC-3.5 (module part), AC-3.6 (module part)
  - **Files**: src/modules/shopping/commands/{lists,regularItems,moveListsToCategory}.ts, src/modules/shopping/queries/{getListSettings,listDeleted}.ts, src/modules/shopping/index.ts, schemas.ts, src/app/(app)/(shell)/money/settings/categories/actions.ts (calls `shopping.moveListsToCategory` right after `finance.deleteCategory`, same transaction) and a test that every caller of `deleteCategory` does, tests/integration/shopping-settings.test.ts
  - **Acceptance criteria**:
    - As in [contracts/shopping-module.md](contracts/shopping-module.md) for `createList`, `updateList`, `reorderLists`, `deleteList`, `restoreList`, `saveRegularItem`, `removeRegularItem`, `reorderRegularItems`, `moveListsToCategory`, `getListSettings`, `listDeleted`; Zod checks per `data-model.md` `lists.name`, `lists.category_id`, `regular_items.name`, `regular_items.group_key`, `regular_items.default_quantity`, `regular_items.is_not_must`.
    - A new recurring list starts its first trip (empty). The category must be a visible category of the house (`finance.listCategories`).
    - Regular-item changes never touch the current trip (AC-3.2); `next-trip.ts` (T011) uses them from the next trip.
    - Deleting the main list is refused (`main_list`); a deleted list takes its current trip and regular items with it; restoring brings them back unchanged; past trips and expenses stay.
  - **Tests**: integration "005 AC-3.1 a regular item's name is unique in its list ignoring case and spaces", "005 AC-3.2 changing regular items leaves the current list alone and shapes the next", "005 AC-3.4 a new list has a name, a category and an empty current list", "005 AC-3.5 a changed category applies to trips finished afterwards only", "005 AC-3.6 Supermarket can't be deleted; another list is deleted and restored unchanged"; deleting a category moves the lists that use it.
  - **How to test manually**: `npm run test:integration -- shopping-settings`: passes.
  - **As built**: `moveListsToCategory` sits in `commands/lists.ts` with the other list commands (no file of its own). A list's category must be a visible category of the house, else `not-found`; another house's list is `not-found` too. `reorderLists` takes exactly the recurring lists other than Supermarket and `reorderRegularItems` exactly the list's items, each once, else `invalid`. `deleteList` marks the list, its current trip and its regular items with the same moment, and `restoreList` brings back exactly what has that moment (compared in the database, which keeps microseconds); a restored list whose name was taken meanwhile is `name-taken`. Money's delete-category action calls `moveListsToCategory` right after `deleteCategory` in one transaction; with nothing to move to (a category used only by lists), the lists are left with no category and their finish form asks for one. Deleted lists follow too, so a restored one never points at a deleted category. A source-level test (money/settings/categories/lists-follow.test.ts) checks every caller of `deleteCategory`. After the independent review: `moveListsToCategory` moves lists only to another live category of the house (else `not-found`), so a hand-made call can't point them at another house's or a deleted one; `updateList` accepts the list's own category back even when it's hidden; Supermarket's name may be emptied (it then shows the translated name), any other list's may not (`invalid`); regular-item changes take a shared lock on the list, so they can't slip in beside its deletion; leaving out `isNotMust` when changing a regular item keeps its mark. `getListSettings` answers `not-found` for a malformed id too (its page shows "page not found").

- [x] T015 [US3] Build the list's settings, a new list and Shopping settings
  - **Blocked by**: T013, T014
  - **Covers**: AC-3.1, AC-3.2, AC-3.4, AC-3.5, AC-3.6
  - **Files**: src/app/(app)/(shell)/shopping/lists/[id]/settings/ (page, forms, actions), shopping/lists/new/, shopping/settings/ (page: order, "Add list", "Deleted" with "Restore"), shopping/page.tsx (links), messages/*.json, tests/e2e/shopping-settings.spec.ts
  - **Acceptance criteria**:
    - Routes as in [contracts/routes.md](contracts/routes.md). Reordering with up and down buttons (no drag needed), keyboard-operable.
    - Supermarket has no "Delete list"; its name can be changed (empty shows the translated Supermarket name).
    - Deleting a list shows a toast with "Undo"; "Deleted" lists and restores.
  - **Tests**: e2e "005 AC-3.1 regular items can be added, changed, marked not-must and reordered", "005 AC-3.2 the current list doesn't change when regular items do", "005 AC-3.4 a new recurring list appears with its category", "005 AC-3.5 renaming and reordering lists shows everywhere", "005 AC-3.6 a deleted list comes back from Deleted, and Supermarket has no Delete".
  - **How to test manually**: quickstart Scenario 3.
  - **As built**: `/shopping/settings` (`settings/page.tsx`, `ListOrderButtons.tsx`, `RestoreListButton.tsx`, `actions.ts`), `/shopping/lists/new` (`NewListForm.tsx`, `actions.ts`) and `/shopping/lists/[id]/settings` (`ListDetailsForm.tsx`, `RegularItems.tsx` with the add form and each item's sheet, `DeleteListButton.tsx`, `actions.ts`). Moving a list or a regular item swaps it with its neighbour and saves the whole order (`reorderLists`, `reorderRegularItems`). "List settings" sits beside "Shopping mode" on a recurring list; "Shopping settings" under the lists on Shopping. A quick list's settings address is "page not found". `listName` now shows a renamed Supermarket's own name everywhere (it showed the translated name before), with `isTyped` for its direction. The e2e fixture's `otherLists` are now in the order given. After the independent review: moving is done by two new module commands, `moveList` and `moveRegularItem`, which lock the rows before reading the order, so two moves at once both count; the up and down buttons (`settings/OrderButtons.tsx`, shared by both screens) stay usable while a move saves, keep the focus on the button pressed (or the other one at an end) and announce the new place; the details form sends only what was changed, and asks for a category when the list has none; a name or category problem moves the focus to its field; after removing a regular item the focus goes to the add form. The settings screens don't refresh live (contracts/routes.md: Live No). New e2e fixture: `listCategoryKeyOf`.

**Checkpoint**: each house can shape its lists.

---

## Phase 6: User Story 4 — Quick lists for a short trip (P2)

**Goal**: a short list that is finished once and then goes to history.

**Independent test**: quickstart Scenario 4.

- [x] T016 [US4] Add quick lists: the module, the new-list page and their finish
  - **Blocked by**: T015
  - **Covers**: AC-4.1, AC-4.2, AC-4.3, AC-4.4
  - **Files**: src/modules/shopping/commands/createQuickList.ts, commands/finishTrip.ts (quick lists: archive the list, move chosen unchecked items to a recurring list's current trip, skipping names already there), src/modules/shopping/index.ts, src/app/(app)/(shell)/shopping/quick/new/, shopping/page.tsx ("+ Quick list"), shopping/lists/[id]/page.tsx ("Delete" for a quick list), shopping/lists/[id]/finish/ (category choice, Supermarket first; "add to a recurring list"), messages/*.json, tests/integration/shopping-quick.test.ts, tests/e2e/shopping-quick.spec.ts
  - **Acceptance criteria** (research R7):
    - A quick list is a `lists` row with `kind = 'quick'`, no category, no regular items, one trip; `data-model.md` `lists.name` for quick lists (0–40, empty shows "Quick list" and its creation date in the house's time zone).
    - Its finish form starts on the Supermarket category, changeable; its unchecked items can be added to a recurring list's current list; then `lists.archived_at` is set and no new trip starts.
    - Deleting before finishing is a soft delete, restorable from "Deleted".
    - From T013's review: the finish form's "{list} has a new list" message and its return to the list page assume a recurring list; for a quick list, say it's finished (no new list) and go back to Shopping.
  - **Tests**: integration and e2e "005 AC-4.1 a quick list without a name shows Quick list and the date", "005 AC-4.2 a quick list's items are shared live like any list", "005 AC-4.3 finishing a quick list uses the chosen category and archives it", "005 AC-4.3 a quick list's unchecked items go to the chosen recurring list, skipping names already there", "005 AC-4.4 a deleted quick list comes back from Deleted".
  - **How to test manually**: quickstart Scenario 4 (step 3's history comes in T017; until then the list simply leaves Shopping).
  - **As built**: `createQuickList(tx, { name? })` stores an empty name as none (shown as "Quick list · date" by `listName`). `finishTrip` on a quick list sets `archived_at` and starts no trip; with `moveToListId` (refused as `invalid` on a recurring list; `not-found` for a list that isn't an open recurring list of the house) the carried items go to that list's current trip, which is locked first, as they were (group, quantity, note, not-must) except names already there. The audit columns name whoever finished, so a moved item shows them as its adder, as carried-over items do. The finish form for a quick list: a category Select starting on the visible Supermarket category (or "Choose a category" when there is none), the "Not bought" items ticked with "Add them to" (recurring lists only, Supermarket first), and afterwards Shopping with "{list} is done." A quick list's page has "Delete list" (T015's button) instead of settings. Fixtures `addQuickListTo` and `listStateOf`; `tripExpensesOf` also gives the category's key. After the independent review: a list's screens left open when it's finished (a quick list) or deleted say so with "Back to Shopping" instead of "page not found" (`listEnded`, `ListEnded.tsx`), which is how a second phone on the finish form learns someone finished (AC-2.9); `finishTrip` locks the list before the trip, the order `deleteList` uses; moved items skip a name added at the same moment (`onConflict`, as `addItem`), and if the target list is being finished meanwhile they go to its next list; a quick list's chosen category must be visible; "Add them to" has "Don't add them".

---

## Phase 7: User Story 5 — History of past trips (P2)

**Goal**: every finished trip, with money's current amounts.

**Independent test**: quickstart Scenario 5.

- [x] T017 [US5] Build history and the trip page
  - **Blocked by**: T016
  - **Covers**: AC-5.1, AC-5.2, AC-5.3, AC-5.4
  - **Files**: src/modules/shopping/queries/{listTrips,getTrip}.ts, src/modules/shopping/index.ts, src/app/(app)/(shell)/shopping/history/, shopping/trips/[id]/, shopping/page.tsx and shopping/lists/[id]/page.tsx ("History" links), messages/*.json, tests/integration/shopping-history.test.ts, tests/e2e/shopping-history.spec.ts
  - **Acceptance criteria** (research R5):
    - `listTrips(tx, { listId? })`: finished trips of every list (quick lists included), newest first, with date, store, who finished it, and the amounts from `finance.listExpensesBySource`; the list filter in the address (`?list=`).
    - `getTrip`: bought and not-bought items, links to `/money/expenses/<id>`, "changed in money" when the current amount differs from what was typed, "deleted in money" when deleted.
  - **Tests**: integration and e2e "005 AC-5.1 history lists trips newest first with store, shopper and amounts", "005 AC-5.2 a trip shows bought and not-bought items and links to its expenses", "005 AC-5.3 a trip shows its expense's new amount, or that it was deleted, after a change in money", "005 AC-5.4 history shows every list's trips and filters by list".
  - **How to test manually**: quickstart Scenario 5; then the money link from T013 (an expense's "came from: shopping trip") opens its trip.
  - **As built**: `listTrips(tx, { listId?, after? })` returns `{ trips, hasMore }`, 50 trips a page (`TRIPS_PER_PAGE`), "Older trips" going on after the last one shown. Each trip has `must` and `notMust` as `TripAmount` (the expense's id, its amount now, what was typed, `changed`, `deleted`) and a `total` of what isn't deleted; a 0 amount has no expense and shows ₪0.00. A deleted list's trips stay in history (AC-3.6), so money's links to them keep working. `getTrip` adds `bought` and `notBought`, grouped in AC-3.3's order. The history filter is a small form with "Show" (choosing doesn't navigate by itself), offering the recurring lists (a quick list has one trip); a list given in the address that isn't offered is still shown as chosen; `?list=` or `?after=` that aren't ids are ignored. Paging compares in the database, which keeps microseconds. Names and stores in the detail line are isolated for right-to-left text. Rows reuse `MoneyRow` (the total, "date · store · who", the finisher's avatar, chips for each side and "changed in money"); the trip page links each amount to its expense, except a deleted one (money shows a deleted expense as "page not found"). Shared words in `shopping/trip-shown.ts`. The changes after the independent review are listed in its pull request. "History" sits on Shopping and on a recurring list (filtered to it). New e2e fixture: `addFinishedTrip`.

---

## Phase 8: User Story 6 — "I'm going shopping" (P3)

**Goal**: a live sign to the other adults, until the trip is finished or cancelled.

**Independent test**: quickstart Scenario 6.

- [x] T018 [US6] Add "I'm going shopping" to the list and the home screen
  - **Blocked by**: T017
  - **Covers**: AC-6.1, AC-6.2
  - **Files**: src/modules/shopping/commands/setGoing.ts, src/modules/shopping/queries/goingShopping.ts, src/modules/shopping/index.ts, src/app/(app)/(shell)/shopping/lists/[id]/ (button and sign), shopping/page.tsx (sign on each list), src/app/(app)/(shell)/page.tsx (the sign on the home screen, with `LiveRefresh`, only when released), messages/*.json, tests/integration/shopping-going.test.ts, tests/e2e/shopping-going.spec.ts
  - **Acceptance criteria** (research R8):
    - `setGoing(tx, tripId, true)` sets `trips.going_by` and `trips.going_since` together; `false` clears them; finishing clears them (T011).
    - Others see "<first name> is going shopping", live; the shopper sees "You're going shopping" with "Not going after all".
    - A removed member's sign disappears (only active members are returned).
  - **Tests**: integration and e2e (two contexts) "005 AC-6.1 others see who is going shopping, live, until finished or cancelled", "005 AC-6.2 the shopper never sees their own going as news"; a removed member's sign is gone.
  - **How to test manually**: quickstart Scenario 6.
  - **As built**: `setGoing(tx, tripId, going)` checks `going` with Zod and locks the trip; going makes the caller the shopper, unless another current member is going already (`someone-going`, a new error code: nobody's sign is taken over from a screen that hadn't caught up); "Not going after all" clears only the caller's own sign and otherwise changes nothing; a finished trip is `not-current`. `goingShopping(tx)` returns each open list's shopper with `tripId` and `isMe`, Supermarket first, current members only. One client component, `shopping/GoingSign.tsx`, shows the button, the sign, or "You're going shopping" with "Not going after all", on the list page, and (as signs, with the list's name) on the home screen, which gets `LiveRefresh` while shopping is released. Shopping's list cards show the sign as a line. `setGoingAction` sits with the list's other actions. Names are isolated for right-to-left text. The e2e fixture `addFinishedTrip` clears the sign, as finishing does.

---

## Phase 9: User Story 7 — The "Shopping" setup step (P3)

**Goal**: a new house picks its regular items from a suggested list.

**Independent test**: quickstart Scenario 7.

- [x] T019 [US7] Add the "Shopping" setup step at /setup/shopping
  - **Blocked by**: T018
  - **Covers**: AC-7.1, AC-7.2, AC-7.3
  - **Files**: src/modules/shopping/suggested-items.ts (+ test), src/modules/shopping/commands/saveShoppingSetup.ts, src/modules/shopping/index.ts, src/app/(app)/setup/shopping/ (page, form, action), src/app/(app)/setup/next-step.ts (+ test: you → members → money → shopping while shopping is released), src/app/(app)/setup/releases.ts, setup/money (goes on to Shopping), src/modules/identity (checklist knows `shopping`), src/app/(app)/(shell)/page.tsx (checklist step, only when released), messages/*.json (the suggested items, data-model.md's list), tests/integration/shopping-setup.test.ts, tests/e2e/setup-shopping.spec.ts
  - **Acceptance criteria** (research R9):
    - The suggested items are the list in data-model.md ("Suggested items for the setup step"), as the owner approved it with the plan, each with a message key and a group; shown by group, none ticked, in the admin's language.
    - The admin ticks items, adds their own and changes an item's group or quantity; Save adds them as the Supermarket list's regular items and to its current trip, skipping names already there, and marks the step done; Skip leaves it on the checklist.
  - **Tests**: unit: every suggested item has a group and both translations; integration and e2e "005 AC-7.1 the Shopping step shows suggested items by group, none ticked", "005 AC-7.1 the admin can add their own item and change an item's group or quantity", "005 AC-7.2 saved items become regular items and are on the current list", "005 AC-7.3 an unfinished Shopping step is on the checklist, and finishing it twice adds nothing twice".
  - **How to test manually**: quickstart Scenario 7.
  - **As built**: "005 AC-7.1 the Shopping step shows suggested items by group, none ticked" is an e2e test; the integration side of it is the unit test of the list and its two translations (the screen is what shows them). Also tested: saving with nothing ticked finishes the step, and a removed regular item or list item of the same name comes back once. A suggested name typed under "Your own items" ticks that item, in its own group unless the admin chose one. the suggested list (46 items, `SUGGESTED_ITEMS`) is translated under `setup.shopping.items`. `saveShoppingSetup(tx, { items })` is for admins only; it locks the Supermarket list and its current trip, adds each name once as a regular item (a name that's one already keeps it as it is) and puts it on the current list (a name already there stays as it is), then finishes the step. On the screen a ticked item shows its quantity and group; "Your own items" adds more (a name already chosen is refused, and a suggested name typed by hand ticks that item). Money basics' Save and Skip now go on to Shopping while it's released and unfinished (`afterMoneyStep`); Shopping's go home. `next-step.ts` takes `{ finance, shopping }` (`setupReleases()`), and the step count is five. The existing setup e2e tests (create-house, setup-members, setup-money) and houses.test.ts follow the fifth step. The release-gate test also covers `setup/shopping`.

---

## Phase 10: User Story 8 — Only the house's adults see its lists (P1, sweep)

**Goal**: one check over everything built: roles, isolation, audit, the switch; and the seeded data for the owner's test.

**Independent test**: quickstart Scenario 8.

- [x] T020 [US8] Check access, audit and the switch across all of shopping, and seed House A's lists
  - **Blocked by**: T019
  - **Covers**: AC-8.1, AC-8.2, AC-8.3, AC-8.4
  - **Files**: tests/integration/shopping-access.test.ts (every command and query as admin, adult, another house's member, a newcomer and a removed member; every change kind in the audit log), tests/e2e/production/shopping.spec.ts (shopping addresses answer 404 in a production-mode build, no menu entry, no "+" kind, no home sign, no checklist step), scripts/seed.ts and scripts/seed-shopping.ts (research R14) and tests/integration/seed.test.ts, src/app/(app)/(shell)/shopping/release-gate.test.ts if a page or action was missed, docs/architecture/architecture.md (change log)
  - **Acceptance criteria**: SC-005 and SC-006: every action succeeds for admins and adults of the house and is refused for everyone else, with nothing of another house revealed; every change is in the audit log with who, when and what changed; with `shopping` off in production every shopping address is "page not found"; the seed gives House A about 15 regular items, a current trip with some items checked, two finished trips with their expenses (this month and last), a finished quick list and a "Pharmacy" list, all made up; House B keeps only its Supermarket list.
  - **Tests**: integration "005 AC-8.1 no command or query reaches another house's shopping", "005 AC-8.2 a newcomer and a removed member receive no live changes" (the member is removed while subscribed, then a change is sent), "005 AC-8.3 every shopping change is in the audit log with its actor"; e2e (production mode) "005 AC-8.4 shopping addresses are not found while shopping is off".
  - **How to test manually**: quickstart Scenario 8, steps 1 and 2; `npm run db:reset` then sign in as Admin A: the seeded lists and trips are there.
  - **As built**: tests/integration/shopping-access.test.ts runs every shopping command and query (3 reads, 7 lists, 20 changes, 3 creates, and the setup step) as an admin and an adult (all succeed; the setup step is admins' only), as another house's member (each refused as not found or not valid, lists show none of the house's ids, and a fingerprint of the house's shopping rows is unchanged), and as a newcomer and a removed member (all `not-allowed`); a fifth test goes straight at the tables as another house's member (RLS: nothing seen, nothing changed, an insert refused). The audit test checks each kind of change of the four tables with its actor, and an item's quantity before and after. AC-8.2's newcomer and removed-member case joined the Realtime tests in tests/integration/realtime.test.ts (`loginWithoutHouse` now returns its password). The production-mode test (tests/e2e/production/shopping.spec.ts) runs with `finance` off too; that shopping needs both switches is the release-gate test's. The seed (scripts/seed-shopping.ts) links the finished trips to the money seed's "Weekly shop" and "Pharmacy" expenses instead of adding new ones, so money's documented totals stay the same; names are in English, as the money seed's are. After the independent review: a new list with another house's category is checked to be refused, and a quick list and the house setup to land in one's own house; the fingerprint covers whole rows; the audit test also checks when each change was stamped; the production-mode test opens House A's real seeded list and trip; and re-seeding leaves the testers' trips, stores and lists alone (it reuses a store or regular item of a seeded name, gives current items new ids, and makes the Pharmacy list once), with times in Israel's time zone, summer or winter.

---

## Phase 11: The phase pull request and release

- [x] T021 Open the phase pull request into `main` and write specs/005-shopping/release-notes.md
  - **Blocked by**: T020
  - **Covers**: none (checks SC-001, SC-002, SC-008 on the real thing)
  - **Files**: specs/005-shopping/release-notes.md, specs/005-shopping/tasks.md
  - **Acceptance criteria**:
    - Claude's checks: `npm run check:ac` reports every criterion covered; CI green on the phase branch; `main` merged into it if it moved on.
    - The phase pull request (CLAUDE.md, "Phase-branch trial"): what the phase built, a link to every task pull request, one combined "How to test" checklist (the quickstart, on two phones, Hebrew and English, SC-001 and SC-002 timed), a pointer to `decisions-for-you.md`, and an empty "What the checks missed" section for the owner.
    - **Claude never merges it.** The owner runs the checklist on its preview, fills in "What the checks missed" and merges; then turns on `shopping` in production when ready (docs/runbooks/release-switches.md).
  - **Tests**: none new; `check:ac` must pass with every criterion required.
  - **How to test manually**: the phase pull request's checklist, by the owner.

- [x] T022 Fixes from the owner's first round of manual tests, on the phase pull request (#112)
  - **Blocked by**: T021
  - **Covers**: AC-2.4, AC-2.5, AC-2.6, AC-2.9, AC-5.4 (as changed on 2026-12-14)
  - **Files**: src/modules/shopping (finishTrip, schemas, errors, queries/historyLists), src/modules/finance (createShoppingExpenses, schemas), the list, shopping-mode, finish and history pages, messages/*.json, the shopping integration and e2e tests, spec.md, quickstart.md, release-notes.md, docs/product/shopping.md
  - **Acceptance criteria**: only the adult going shopping finishes (the module refuses anyone else with `not-going`; others see no "Finish shopping"); two descriptions on the finish form, prefilled and saved on the expenses; both amounts 0 is an error; history's filter offers every list and applies on choosing.
  - **Tests**: `005 AC-2.4`, `005 AC-2.5`, `005 AC-2.6` and `005 AC-5.4` integration and e2e tests; every test that finishes a trip now taps "I'm going shopping" first (tests/integration/finish-as-shopper.ts, the e2e fixtures' `goingBy`).
  - **How to test manually**: round 2 of the owner's checklist on the phase pull request.
  - **Note**: the owner asked for these on the phase pull request itself, not in a task pull request of their own.

---

## Dependencies and execution order

| Task | Blocked by |
| --- | --- |
| T001 tasks and decisions file | — |
| T002 shopping schema and rules | T001 |
| T003 live updates and their proof | T002 (+ owner's Realtime switch) |
| T004 module start, groups, names, Supermarket list | T002 |
| T005 finance additions | T001 |
| T006 module: items | T004 |
| T007 large Checkbox, ShoppingItemRow | T001 |
| T008 Shopping and list screens (US1) | T006, T007 |
| T009 live refresh (US1) | T003, T008 |
| T010 "Shopping item" in "+" (US1) | T008 |
| T011 module: finishing (US2) | T005, T006 |
| T012 shopping mode (US2) | T009 |
| T013 finish form, link from money (US2) | T011, T012 |
| T014 module: lists, regular items, category moves (US3) | T011 |
| T015 list settings screens (US3) | T013, T014 |
| T016 quick lists (US4) | T015 |
| T017 history (US5) | T016 |
| T018 going shopping (US6) | T017 |
| T019 setup step (US7) | T018 |
| T020 access, audit, switch sweep, seed (US8) | T019 |
| T021 phase pull request | T020 |

- Phase 2 must be merged before any screen.
- The stories follow priority order: US1, US2 (P1), US3–US5 (P2), US6–US7 (P3), and the US8 sweep last, once every action exists.
- T003 waits for one owner action (the Realtime switch on both projects). While it waits, T004–T008, T010, T011 and T014 can go ahead; T009, T012, T013 and T015 onward wait for it.
- T016–T019 are a chain mostly because they edit the same pages (`shopping/page.tsx`, the list page, the finish form). T016 also needs T014's `restoreList` and `listDeleted` and T015's "Deleted" page (AC-4.4), and T017 shows T016's quick lists.
- The repository routine is one task at a time.

## Parallel opportunities

- T005 (finance additions) and T007 (components) touch neither the migration nor each other's files, so they can be built while T002–T004 are reviewed.
- T010 ("+") and T009 (live refresh) touch different files once T008 is merged.
- T011 (finishing, module) and T012 (shopping mode, screens) touch different files.

## Implementation strategy

1. **MVP = Phases 1–3**: adults share the Supermarket list live on the preview. Nothing changes in production (switch off).
2. Add US2 (shopping mode and finishing): with US1 and US2 the WhatsApp group and typing the receipt are covered.
3. Then regular items and lists, quick lists, history, going shopping and the setup step, in priority order.
4. The US8 sweep and the seed, then the phase pull request (T021). Only the owner merges it into `main` and turns on `shopping`.

## Notes

- Every shopping page and action calls `shoppingPage()` / `shoppingAction()`; links, the menu, "+", the home sign and the checklist step check `shoppingReleased()` (both `shopping` and `finance`). So merging any task into the phase branch, and the phase into `main`, is safe for production.
- Every typed amount goes through `parseShekels`; every amount from the database through `toAgorot`. Shopping never writes finance's tables: expenses only through `finance.createShoppingExpenses` (research R4).
- Every name goes through `names.ts` in TypeScript and the `name_key` trigger in SQL; they're tested against the same table (research R3).
- Architecture docs and decision-log entries go in the task that makes the change (listed in each task's Files).
