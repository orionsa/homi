# Feature Specification: Shopping lists

**Feature Branch**: `005-shopping/spec`

**Created**: 2026-12-11

**Status**: Clarified, waiting for the product owner's approval

**Changed 2026-12-14** after the product owner's first round of manual tests on the phase pull request (#112): only the adult going shopping finishes (AC-2.4, AC-2.9), each expense gets a description (AC-2.5), a trip with no cost can't be finished (AC-2.6), and history's filter offers every list and applies on choosing (AC-5.4).

**Changed 2026-12-31** by [spec 014](../014-add-many-items/spec.md): the group a name gets (AC-1.3) is the last one other than "Other", also after the item was removed. The add field takes many lines, one item per line, with an Add button; Enter makes a new line (AC-1.2, AC-1.3). A name already on the list opens the existing item only when it was the only line and had no quantity; otherwise its quantity is updated, or it stays as it is (AC-1.8).

**Input**: User description: "Shopping lists, as described in docs/product/shopping.md (phase 1, milestone 2). Recurring lists (Supermarket first, more can be added) with regular items (name, group, optional default quantity, optional not-must) and a default expense category; quick lists (השלמות) with a single cycle. The cycle: a new current list starts from regular items; anyone adds/removes items with optional quantity or note, updates live on every phone, past items suggested while typing; shopping mode with big checkboxes grouped by type and an "in the cart" section; Finish shopping picks/adds a store, enters must and not-must amounts, and creates the expense(s) through the finance module in the list's category with the shopper as payer and today's date; unchecked items can carry over; the list is archived and a new one starts. History of past trips (date, store, items, amounts). "I'm going shopping" notifies other adults, but notifications are a later spec: flag how to handle it. Do not invent product behaviour beyond docs/product; list open points as questions for the product owner."

**Sources**: [shopping.md](../../docs/product/shopping.md), [finance.md](../../docs/product/finance.md) (expenses, stores, categories), [houses-and-members.md](../../docs/product/houses-and-members.md) (roles, onboarding step "Shopping"), [00-overview.md](../../docs/product/00-overview.md), [notifications.md](../../docs/product/notifications.md), [ui-ux.md](../../docs/product/ui-ux.md), [data-model.md](../../docs/architecture/data-model.md) (shopping), [architecture.md](../../docs/architecture/architecture.md) (realtime shopping list), [spec 003](../003-money/spec.md), [spec 006](../006-app-shell/spec.md), [constitution](../../.specify/memory/constitution.md).

## Overview

Today the household's shopping list lives in a WhatsApp group: someone writes "we're out of milk", someone else forgets to read it, and after the trip the receipt is typed into the Sheet by hand. This spec moves the list into Homi:

- the **Supermarket list** is shared by the house's adults and changes live on every phone;
- every new list **starts from the house's regular items**, so nobody rewrites "milk, bread, eggs" each week;
- in the store, **shopping mode** shows big checkboxes grouped by type, and checked items move into "in the cart";
- **Finish shopping** asks for the store and the must and not-must amounts from the receipt, and turns them into expenses in the money screens (spec 003), so the trip never has to be typed in twice;
- items left unchecked can **carry over** to the next list;
- **quick lists** (השלמות) cover a short trip for a few things;
- **history** shows past trips;
- a new house gets a **"Shopping"** setup step to pick its regular items.

**Actors**

- **Adult**: an admin or adult member. Both use shopping lists in the same way ([houses-and-members.md](../../docs/product/houses-and-members.md#roles)); in phase 1 every member with a login is one of them.
- **Kid**: a profile without a login. Never sees shopping lists.
- **Product owner**: approves the spec and the plan and tests the finished feature on a preview link.

## Clarifications

### Session 2026-12-12

- Q: Before the notifications spec exists, what does "I'm going shopping" do? → A: The list and the home screen show "<name> is going shopping" to the other adults, live, until the trip is finished or they tap "Not going after all". The phone notification is added by the notifications spec. (AC-6.1, FR-020)
- Q: Must the list work in a store with no reception and sync later? → A: No. Phase 1 is online only: a change that can't be saved says so clearly and can be tried again. Working offline and syncing later is out of scope. (AC-1.7)
- Q: Which expense category does a quick list's trip go to? → A: Supermarket by default, changeable on the finish form. (AC-4.3)

## User Scenarios & Testing *(mandatory)*

### User Story 1 - One shared list that updates live (Priority: P1)

During the week, an adult notices the milk is finished, opens the Supermarket list and starts typing "mi…". Homi suggests "Milk", and one tap adds it. Their partner, who has the list open on their own phone, sees it appear straight away. The partner removes "Cucumbers" because there are still some at home.

**Why this priority**: This replaces the WhatsApp group. Without a shared, current list nothing else in shopping matters.

**Independent Test**: On a preview link, open House A's Supermarket list on two phones (or two browsers) signed in as its two adults. Add an item from a suggestion on one, then type a new item with a quantity and a note. Both appear on the other phone without refreshing. Remove an item, undo, then remove it again.

**Acceptance Scenarios**:

1. **AC-1.1** — **Given** an adult, **When** they open Shopping from the app's menu (the drawer on phones, the sidebar on computers, after Money, as in spec 006), **Then** they see the house's lists with the Supermarket list first, and opening a list shows its current items grouped by type (AC-3.3), with the number of items.
2. **AC-1.2** — **Given** a current list, **When** an adult types an item name, **Then** Homi suggests matching items while they type: the list's regular items and items the house has put on any list before, those used most often first, leaving out items already on the current list. One tap on a suggestion adds it with its group (and default quantity, for a regular item).
3. **AC-1.3** — **Given** a typed name with no suggestion picked, **When** the adult adds it, **Then** it is added with the group that name had last time in this house, or "Other" when the name is new; the group can be changed on the item.
4. **AC-1.4** — **Given** an item on the current list, **When** an adult adds or changes its quantity (free text, up to 20 characters, for example "2" or "1 kg") or its note (up to 100 characters), **Then** they are shown on the item everywhere.
5. **AC-1.5** — **Given** an item on the current list, **When** an adult removes it, **Then** it disappears from the list, a message offers "Undo" for a few seconds, and removing a regular item only removes it from this list, not from the regular items.
6. **AC-1.6** — **Given** two adults of the same house with the same list open, **When** one adds, changes, removes or checks an item, **Then** the other sees the change within a few seconds without refreshing, and nobody outside the house receives it.
7. **AC-1.7** — **Given** a change that could not be saved (for example, no connection), **When** it fails, **Then** the person is told the change wasn't saved and can try again; the list never shows a change as saved when it wasn't. Phase 1 works online only; nothing is kept on the phone to send later.
8. **AC-1.8** — **Given** the same item name already on the current list, **When** an adult tries to add it again, **Then** Homi shows the existing item instead of adding a second one, so its quantity can be changed.
9. **AC-1.9** — **Given** an adult on any screen with the "+" button, **When** they tap it and choose "Shopping item" (or it opens straight away when it's the only kind, as in spec 006, AC-1.6), **Then** they can add an item to the Supermarket list's current list, with the same suggestions as AC-1.2, and can pick another list before saving.

---

### User Story 2 - Shop, then finish the trip and log it as expenses (Priority: P1)

In the supermarket, an adult taps "Shopping mode". The list shows big checkboxes grouped by type; each item they tick moves down into "In the cart". At the checkout they tap "Finish shopping", pick Shufersal, enter ₪412.30 must and ₪58.90 not-must from the receipt, and save. Two expenses appear in this month's money in the Supermarket category, paid by them, today. Homi asks about the two items they didn't find. They keep one for next time. The list starts again from the regular items plus that one item.

**Why this priority**: This is what connects shopping to money and removes typing the receipt into the Sheet. It's the end of every cycle.

**Independent Test**: On a preview link, on House A's Supermarket list, enter shopping mode, check some items, finish with a new store and both amounts. See the two expenses in the money screen (category, payer, date, store, must and nice-to-have, "came from: shopping trip"). Keep one unchecked item and drop another. See the new current list with the regular items plus the kept item.

**Acceptance Scenarios**:

1. **AC-2.1** — **Given** a current list, **When** an adult taps "Shopping mode", **Then** the items show with large checkboxes (at least 44 by 44 points), grouped by type in a fixed order, with not-must items marked "not-must", and an "In the cart" section below.
2. **AC-2.2** — **Given** shopping mode, **When** an adult checks an item, **Then** it moves into "In the cart", records who checked it and when, and can be unchecked to move back; other phones see it as in AC-1.6.
3. **AC-2.3** — **Given** shopping mode, **When** an adult adds an item, **Then** it can be added there as in AC-1.2 and AC-1.3, without leaving shopping mode.
4. **AC-2.4** — **Given** a current list with at least one checked item and the adult who tapped "I'm going shopping" on it (AC-6.1), **When** that adult taps "Finish shopping", **Then** a form asks for the store (picked from the house's stores, or a new one typed in and added to them, as in spec 003, AC-7.6), the must amount and the not-must amount (shekels and agorot, each 0 or more, at most ₪9,999,999.99), and a description for each expense (starting on "קניות" / "Shopping" for must and "קניות שטויות" / "Shopping extras" for not-must, changeable), and shows the list's category, them as payer and today's date. Only that adult can finish: anyone else sees no "Finish shopping" and is told who can; while nobody is going, nobody can finish, and they're told to tap "I'm going shopping" first. The app and the module both refuse it.
5. **AC-2.5** — **Given** the finish form, **When** the adult saves, **Then** in one change: one "must" expense for the must amount and one "nice-to-have" expense for the not-must amount are created (an amount of 0 creates no expense), each in the list's category, with them as payer, today's date in the house time zone, the chosen store, its description from the form (empty means none) and source "shopping trip" linked to the trip; the trip is archived with its store, amounts, who finished it and when; and a new current list starts (AC-2.7). If any part fails, nothing changes.
6. **AC-2.6** — **Given** the finish form with both amounts 0, **When** the adult saves, **Then** it is an error like an empty field ("This trip comes to 0…"), on the must amount, and nothing is finished. One amount of 0 is fine. [Changed 2026-12-14 by the product owner: was a "No cost" confirmation.]
7. **AC-2.7** — **Given** a finished trip with unchecked items, **When** it is saved, **Then** Homi lists those items, all ticked to carry over, and the adult can untick any; the new current list starts with all the regular items plus the ticked items (a carried-over item that is also a regular item appears once), each carried-over item marked as carried over.
8. **AC-2.8** — **Given** expenses created by a trip, **When** they are shown in money, **Then** they say "came from: shopping trip" with a link to that trip in history, and can be edited or deleted like any expense (spec 003, User Story 1).
9. **AC-2.9** — **Given** "Finish shopping" open twice on the same list (the shopper's two phones, AC-2.4), **When** the second one saves, **Then** they are told the trip was already finished, and no second set of expenses is created.

---

### User Story 3 - Regular items and the house's recurring lists (Priority: P2)

In house settings, an adult edits the Supermarket list's regular items: adds "Oat milk" in Dairy with a default quantity of 2, marks "Bamba" as not-must and removes "Yeast". They add a second recurring list, "Pharmacy", with its own regular items and the Supermarket category.

**Why this priority**: The regular items are what make the list faster than WhatsApp, but the Supermarket list already works (with items added by hand) without editing them.

**Independent Test**: On a preview link, edit House A's Supermarket regular items (add, change, mark not-must, reorder, remove), see the next new list start from them; add a "Pharmacy" list with a category and regular items, rename it, delete it and restore it.

**Acceptance Scenarios**:

1. **AC-3.1** — **Given** an adult in a recurring list's settings, **When** they add or change a regular item, **Then** it has a name (up to 60 characters, unique in that list ignoring case and spaces), a group, an optional default quantity and an optional "not-must" mark, and the items can be reordered.
2. **AC-3.2** — **Given** a change to a list's regular items, **When** it is saved, **Then** it applies from the next new list on; the current list is not changed by it.
3. **AC-3.3** — **Given** any item, **When** a group is chosen, **Then** it is one of a fixed list of groups, translated: Fruit and vegetables, Dairy and eggs, Bread and bakery, Meat and fish, Pantry, Frozen, Drinks, Snacks and sweets, Cleaning and household, Personal care and pharmacy, Baby, Other. Lists and shopping mode show the groups in this order. [Default assumed; confirm or change.]
4. **AC-3.4** — **Given** an adult in house settings, **When** they add a recurring list, **Then** it has a name (up to 40 characters, unique in the house ignoring case and spaces) and a default expense category (any visible category of the house), and starts its first current list from its regular items (none at first).
5. **AC-3.5** — **Given** a recurring list, **When** an adult renames it, changes its category or reorders the lists, **Then** the change shows everywhere; a changed category applies to trips finished from then on, never to past expenses.
6. **AC-3.6** — **Given** a recurring list other than Supermarket, **When** an adult deletes it, **Then** it disappears with its current list and regular items, its past trips and their expenses stay, and it can be restored from "Deleted" in shopping settings, unchanged. The Supermarket list can be renamed but never deleted, and is always shown first.
7. **AC-3.7** — **Given** a house that has the shopping feature for the first time (a new house, or one that existed before this feature), **When** an adult first opens Shopping, **Then** it has a Supermarket list with the Supermarket category and a current list, even if the setup step (User Story 7) was skipped.

---

### User Story 4 - Quick lists for a short trip (Priority: P2)

On the way home, an adult creates a quick list "Eggs and milk", adds the two items, buys them at the corner shop and finishes it with one must amount. The quick list disappears from Shopping and shows up in history.

**Why this priority**: Short trips happen often, but they can be handled on the Supermarket list until this exists.

**Independent Test**: On a preview link, create a quick list, add items, check them, finish with an amount and see the expense and the list in history; create another and delete it without finishing.

**Acceptance Scenarios**:

1. **AC-4.1** — **Given** an adult in Shopping, **When** they create a quick list, **Then** they give it a name (up to 40 characters, optional; "Quick list" and the date when empty) and it starts empty, without regular items.
2. **AC-4.2** — **Given** a quick list, **When** adults add, change, remove and check items, **Then** it behaves like a current list (User Stories 1 and 2), live on every phone.
3. **AC-4.3** — **Given** a quick list, **When** an adult finishes it, **Then** the finish form is the same as AC-2.4 and AC-2.5, with the category defaulting to Supermarket and changeable on the form; unchecked items can be added to a recurring list's current list instead of carried over; then the quick list is archived and no new list starts.
4. **AC-4.4** — **Given** a quick list, **When** an adult deletes it before finishing, **Then** it disappears and can be restored from "Deleted" in shopping settings.

---

### User Story 5 - History of past trips (Priority: P2)

An adult wants to know when they last bought nappies and how much last week's trip cost. They open the Supermarket list's history and see each past trip with its date, store, amounts and items.

**Why this priority**: Useful, but not needed to replace WhatsApp or the Sheet.

**Independent Test**: On a preview link, after two finished trips on House A's Supermarket list and one quick list, open history and see each trip's date, store, who shopped, amounts and items (bought and not bought); open a trip's expense from it.

**Acceptance Scenarios**:

1. **AC-5.1** — **Given** a list with finished trips, **When** an adult opens its history, **Then** they see its trips newest first, each with its date, store, who finished it, the must and not-must amounts and its total.
2. **AC-5.2** — **Given** a trip in history, **When** an adult opens it, **Then** they see its items, split into bought (checked) and not bought, and links to the expenses it created.
3. **AC-5.3** — **Given** an expense created by a trip, **When** it is edited or deleted in money, **Then** the trip in history shows the expense's current amount, or that it was deleted, so history and money never disagree.
4. **AC-5.4** — **Given** finished quick lists, **When** an adult opens Shopping's history, **Then** they appear there too, with all trips from every list together, newest first, and can be filtered by list: the filter offers every list (Supermarket, the other recurring lists, and quick lists with a finished trip), and choosing one shows its trips straight away, with no "Show" button.

---

### User Story 6 - "I'm going shopping" (Priority: P3)

Before leaving for the supermarket, an adult taps "I'm going shopping", so their partner can add last-minute items.

**Why this priority**: The product docs say this notifies the other adults. Phone notifications and the in-app notification list arrive with the notifications spec. Until then, this spec shows a live sign instead (product owner, 2026-12-12).

**Independent Test**: On a preview link, as House A's first adult, tap "I'm going shopping" on the Supermarket list; as the second adult, see that the first adult is shopping when opening Shopping or the home screen; finish the trip and see the sign disappear.

**Acceptance Scenarios**:

1. **AC-6.1** — **Given** a current list, **When** an adult taps "I'm going shopping", **Then** the list and the home screen show "<name> is going shopping" to the other adults, live, until the trip is finished or they tap "Not going after all"; the phone notification is added by the notifications spec.
2. **AC-6.2** — **Given** an adult who taps "I'm going shopping", **When** it is shown, **Then** it is never shown as news to that adult themself (overview: nobody is notified of their own action).

---

### User Story 7 - The "Shopping" setup step (Priority: P3)

While setting up a new house, after "Money basics", an admin sees a list of common items and ticks the ones the house buys every week. They become the Supermarket list's regular items.

**Why this priority**: It speeds up the first week, but the same items can be added in settings or on the list itself.

**Independent Test**: On a preview link, create a new house, reach the "Shopping" step, tick some suggested items, add one of your own, finish, and see them as regular items and on the first Supermarket list. Create another house, skip the step, and see it on the setup checklist.

**Acceptance Scenarios**:

1. **AC-7.1** — **Given** house creation after the "Money basics" step, **When** the admin reaches "Shopping", **Then** they see a suggested list of common items (in their language), grouped by type, none ticked, and can tick items, add their own and change an item's group or quantity.
2. **AC-7.2** — **Given** ticked items, **When** the admin saves the step, **Then** they become the Supermarket list's regular items and are on its current list, and the step is marked done.
3. **AC-7.3** — **Given** a house whose "Shopping" step isn't finished (including every house that existed before this feature), **When** an admin opens the home screen, **Then** the setup checklist shows it, as in spec 002, AC-1.7; finishing it with items that are already regular items doesn't add them twice.

---

### User Story 8 - Only the house's adults see its lists (Priority: P1)

Shopping lists, items and trips belong to one house and are seen and changed only by its active adults and admins.

**Why this priority**: House isolation is a constitution rule (III) and lists carry live updates to phones, which is a new way for data to leave the server.

**Independent Test**: Automated isolation and role tests; on a preview link, House B's adult sees none of House A's lists, items or trips and receives none of its live changes.

**Acceptance Scenarios**:

1. **AC-8.1** — **Given** any shopping action or page, **When** someone who is not an active adult or admin of the house tries it, **Then** it is refused and nothing is shown or changed, checked by the app and by the database.
2. **AC-8.2** — **Given** live updates to a list, **When** they are delivered, **Then** only signed-in active adults and admins of that list's house receive them.
3. **AC-8.3** — **Given** any change in this spec, **When** it is saved, **Then** it is in the house's audit log (who, when, before and after).
4. **AC-8.4** — **Given** production with the `shopping` release switch off, **When** anyone opens a shopping page, **Then** they see the not-found page, the menu shows no Shopping, and "+" offers no shopping item; on previews and locally the switch is on.

---

### Edge Cases

- **A member is removed from the house or leaves it while their items are on the list**: the items stay; "added by" and "checked by" show them as "former member". If they were "going shopping", the sign disappears.
- **A member erases their account**: shown as "deleted member" on items and trips (spec 001, [privacy.md](../../docs/product/privacy.md#erasing-your-account)).
- **The list's category is hidden or deleted** in money settings: a hidden category still works for the lists that use it. Deleting a category asks where to move its expenses and bills (spec 003, AC-7.5); lists that use it move to the same category.
- **The chosen store is hidden**: not offered for new trips; past trips keep it.
- **A regular item is renamed while it's on the current list**: the current list keeps the old name until the next list (AC-3.2).
- **Finishing with no checked items**: "Finish shopping" isn't offered; removing the items or deleting a quick list is the way out.
- **Two adults change the same item at the same moment**: the later save wins, both changes are in the audit log, and nobody sees an error.
- **Two adults add the same new name at the same moment**: one item is kept (AC-1.8).
- **A phone that was asleep or offline comes back**: it shows the list as it is now, not the old one.
- **Very long lists**: a list of 200 items still opens and scrolls smoothly on a phone.
- **Times near midnight**: the expense date and "today" follow the house time zone (Asia/Jerusalem).
- **Deleting a house** (spec 002): its lists, items and trips are hidden with it and come back with it.
- **The `finance` switch is off but `shopping` is on**: not allowed; shopping is only released after money (Assumptions).

## Requirements *(mandatory)*

### Functional Requirements

**Lists and items**

- **FR-001**: Each house MUST have a Supermarket recurring list, shown first and never deleted, and MAY have more recurring lists, each with a name, a default expense category and regular items.
- **FR-002**: A regular item MUST have a name, a group from a fixed list, an optional default quantity and an optional not-must mark.
- **FR-003**: Each recurring list MUST have exactly one current list at a time, started from its regular items plus any carried-over items.
- **FR-004**: Adults MUST be able to add items to a current list (from suggestions or typed), change their quantity, note and group, remove them with "Undo", and never have the same name twice on one list.
- **FR-005**: Suggestions MUST come from the list's regular items and the house's past items, most used first, leaving out items already on the list.
- **FR-006**: Changes to a list MUST reach every other phone with that list open within a few seconds, without refreshing, and only phones of that house's adults.

**Shopping and finishing**

- **FR-007**: Shopping mode MUST show large checkboxes grouped by type in a fixed order, mark not-must items, and move checked items into "In the cart", recording who checked them and when.
- **FR-008**: Finishing a trip MUST take the store (existing or new), a must amount and a not-must amount, and in one change create up to two expenses through the money feature (category of the list, payer = the person finishing, who must be the one going shopping, today, the store, must or nice-to-have, each with its description, source "shopping trip" linked to the trip); at least one amount must be above 0, archive the trip and start the next list. If anything fails, nothing changes.
- **FR-009**: A trip MUST be finished at most once; a second attempt MUST create nothing.
- **FR-010**: Unchecked items MUST be offered for carrying over, all ticked by default, and the ticked ones MUST be on the next list, marked as carried over.

**Quick lists and history**

- **FR-011**: Adults MUST be able to create quick lists that start empty, have a single trip, are finished like a recurring list and are then archived without starting a new list.
- **FR-012**: History MUST show every finished trip with date, store, who finished it, amounts (as the linked expenses are now), bought and unbought items, and links to its expenses.

**Settings and setup**

- **FR-013**: Adults MUST be able to add, rename, reorder, change the category of, delete and restore recurring lists (except deleting Supermarket), and edit and reorder their regular items; changes apply from the next new list.
- **FR-014**: House creation MUST offer a "Shopping" step after "Money basics" with suggested common items to tick, skippable and shown in the setup checklist for admins until finished, including for houses created before this feature.

**Shared rules**

- **FR-015**: Only active adults and admins of a house MUST be able to read or change its lists, items and trips, or receive their live updates, enforced by the app and by the database.
- **FR-016**: Deleting lists and items MUST be soft deletes, restorable; every change MUST be in the house's audit log.
- **FR-017**: Every new table MUST follow spec 001's household-table rules, and isolation tests MUST prove that no member can read, change or receive live updates of another house's shopping.
- **FR-018**: All new screens MUST be in Hebrew and English, mobile-first, built from the shared components; amounts and dates follow the app's formats.
- **FR-019**: The feature MUST sit behind its own release switch (`shopping`): off in production until the product owner approves it, on locally and on previews.
- **FR-020**: "I'm going shopping" MUST show a live sign with the shopper's name on the list and the home screen to the house's other adults, until the trip is finished or the shopper cancels it.

### Key Entities

- **List**: a recurring list (name, default expense category, order, Supermarket or not) or a quick list (name). Can be deleted and restored.
- **Regular item**: an item a recurring list always starts with. Name, group, default quantity, not-must, order.
- **Trip** (cycle): one round of a list, from a new list to "Finish shopping". Current or finished; when finished: store, must and not-must amounts, who finished it and when, and the expenses it created.
- **Trip item**: an item on one trip. Name, group, quantity, note, who added it, checked (by whom, when), carried over or not, and the regular item it came from, if any.
- **Group**: one of a fixed, translated list of item types used to sort items.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An adult adds an item from a suggestion in one tap, and a new item by typing it in under 5 seconds, on a phone.
- **SC-002**: A change made on one phone appears on another phone with the same list open within 3 seconds on a normal mobile connection.
- **SC-003**: For every finished trip in the test data, the expenses in money equal the amounts entered at finish, to the agora, in the right category, month, payer and store; finishing the same trip twice creates them once.
- **SC-004**: After finishing a trip, the new list contains exactly the regular items plus the carried-over items, with no duplicates.
- **SC-005**: The isolation tests prove zero cross-house reads, changes or live updates for every action and every new table in this spec.
- **SC-006**: The role tests prove that 100% of the actions in this spec succeed for admins and adults of the house and are refused for everyone else.
- **SC-007**: 100% of the acceptance scenarios in this spec are covered by an automated test and a manual test step.
- **SC-008**: A household can run a full week of shopping in Homi (adding items, a trip, a quick trip) without using WhatsApp for the list or typing the receipt into money by hand.

## Out of Scope

- **Phone notifications and the in-app notification list**, including the notification for "I'm going shopping": the notifications spec ([notifications.md](../../docs/product/notifications.md#catalog)). This spec shows only a live sign (AC-6.1).
- **Working offline**: checking or adding items with no connection and syncing later. Phase 1 is online only, with a clear "not saved" message (AC-1.7).
- **The Today screen** ("current shopping list at a glance"): its own spec. Shopping is reached from the app's menu and the "+" button built in spec 006.
- **Spending per store and the average per trip**: the finance dashboard, milestone 3.
- **Phase 2**: "Do the shopping" as a task linked to a list; item prices and real store price comparison.
- **Celebrations** when the shopping is finished: milestone 3.
- **Groups the house can edit**: groups are a fixed list in this spec (AC-3.3).

## Assumptions

- **Every member with a login is an adult or admin**, and both use shopping lists the same way ([houses-and-members.md](../../docs/product/houses-and-members.md#roles)).
- **The must and not-must amounts become two expenses**, one marked must and one nice-to-have, because an expense has one must mark (finance.md); an amount of 0 creates none. Both 0 can't be finished (AC-2.6, the product owner's choice on 2026-12-14).
- **The payer and date of a trip's expenses** are the person finishing and today, as shopping.md says; they're changed afterwards in money like any expense.
- **The fixed list of groups** and its order (AC-3.3) are proposed here, since shopping.md gives only examples ("dairy, vegetables, cleaning…"). Default assumed; confirm or change.
- **Suggested common items** for the setup step are about 40 everyday Israeli supermarket items (milk, cottage cheese, eggs, bread, pita, cucumbers, tomatoes, hummus, rice, pasta, toilet paper, dish soap…), translated; the final list is in the plan for the owner to check. Items are stored as typed, in the language of the person who adds them.
- **Item names** are matched ignoring case and spaces for duplicates and suggestions.
- **"Undo" for removed items** works as for expenses (spec 003); removed items are not listed under "Deleted", since a removed item is simply added again. Deleted lists are.
- **A changed list category** applies only to trips finished afterwards; past expenses keep their category.
- **Shopping depends on money**: the `shopping` switch is turned on in production only when `finance` is on, and finishing a trip creates expenses through the finance module in the same transaction (data-model.md).
- **Shopping in the app frame** (spec 006, [ui-ux.md](../../docs/product/ui-ux.md)): Shopping is listed in the menu after Money; "+" adds a shopping item to the Supermarket list by default (AC-1.9, default assumed; confirm or change). The home screen shows the "going shopping" sign until the Today screen spec places the list at a glance.
- **Seeded test data** gains a Supermarket list with regular items, a current list and two finished trips for House A, so the preview can be tested without setting it up; House B stays empty for isolation tests.
- **The independent-workflow trial** (product owner, 2026-12-11) changes how the tasks of this spec are reviewed and merged, not what the feature does; it is decided in its own docs change before tasks start.
