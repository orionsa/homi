# Contract: shopping module

The public functions of `src/modules/shopping/index.ts`, and the finance functions this spec adds. Every function takes the request's transaction (`tx`) first, checks the signed-in member and their house (`requireMember`, as finance does), validates its input with Zod, and refuses with `ShoppingError` codes: `not-allowed` (no active member), `not-found`, `name-taken`, `already-finished`, `nothing-checked`, `main-list`, `not-current`, `someone-going` (T018: another member is going already), `not-going` (T022: finishing without being the one going shopping), `invalid` (a typed value breaks a rule). *(As built in T004: dashes, like finance's codes.)*

## Queries

| Function | Returns | Covers |
| --- | --- | --- |
| `listLists(tx)` | recurring lists (main first, then `sort_order`) and open quick lists: name, kind, current trip id, number of items, the shopper if going | AC-1.1, 4.1, 6.1 |
| `getCurrentTrip(tx, listId)` | the list, its current trip, items grouped in AC-3.3 order (with added-by and checked-by labels), the shopper | AC-1.1, 2.1, 6.1 |
| `suggestItems(tx, listId, text)` | at most 8 suggestions: name, group, default quantity, is regular (R3) | AC-1.2 |
| `getListSettings(tx, listId)` | name, category, regular items | AC-3.1 |
| `listDeleted(tx)` | deleted lists and quick lists | AC-3.6, 4.4 |
| `listTrips(tx, { listId? })` | finished trips, newest first, with money's current amounts (R5) | AC-5.1, 5.4 |
| `getTrip(tx, tripId)` | one finished trip with items and its expenses' current state | AC-5.2, 5.3 |
| `goingShopping(tx)` | the house's current shoppers (active members only), for the home screen | AC-6.1 |
| `suggestedSetupItems(locale)` | the setup step's list (pure, no database) | AC-7.1 |

## Commands

| Function | Input | Does | Covers |
| --- | --- | --- | --- |
| `addItem(tx, input)` | tripId, name, group?, quantity?, note?, regularItemId? | adds the item, or returns the existing one with the same name (`{ existing: true }`) | AC-1.2–1.4, 1.8, 2.3 |
| `updateItem(tx, input)` | itemId, quantity?, note?, group? | changes it on the current trip | AC-1.4 |
| `removeItem(tx, itemId)` / `restoreItem(tx, itemId)` | — | soft delete and "Undo" | AC-1.5 |
| `setChecked(tx, itemId, checked)` | — | sets or clears checked at and by | AC-2.2 |
| `setGoing(tx, tripId, going)` | — | "I'm going shopping" / "Not going after all" | AC-6.1 |
| `finishTrip(tx, input)` | tripId, storeId or newStoreName, mustAmount, notMustAmount (not both 0), mustDescription?, notMustDescription?, categoryId?, carryOverItemIds, moveToListId? (quick); only by the adult going shopping (`not-going`) | R4, in one transaction | AC-2.4–2.7, 2.9, 4.3 |
| `historyLists(tx)` | none | The lists history's filter offers: every recurring list, then quick lists with a finished trip (T022) | AC-5.4 |
| `createList(tx, input)` / `updateList(tx, input)` | name, categoryId; for update also listId | recurring lists | AC-3.4, 3.5 |
| `reorderLists(tx, listIds)` | — | recurring lists' order | AC-3.5 |
| `deleteList(tx, listId)` / `restoreList(tx, listId)` | — | refuses the main list (`main-list`) | AC-3.6, 4.4 |
| `createQuickList(tx, { name? })` | — | the list and its trip | AC-4.1 |
| `saveRegularItem(tx, input)` / `removeRegularItem` / `reorderRegularItems` | listId, name, group, defaultQuantity?, isNotMust | applies from the next trip | AC-3.1, 3.2 |
| `moveListsToCategory(tx, fromId, toId)` | — | called by money's delete-category action after `finance.deleteCategory` (R6) | edge case |
| `setUpHouseShopping(tx)` | — | the Supermarket list and its first trip (new-house action) | AC-3.7 |
| `saveShoppingSetup(tx, items)` | ticked and own items | regular items and current trip, no duplicates; marks the step done | AC-7.2, 7.3 |

## Finance additions (`src/modules/finance/index.ts`)

| Function | Input | Does |
| --- | --- | --- |
| `createShoppingExpenses(tx, input)` | tripId, mustAmount, notMustAmount, mustDescription?, notMustDescription?, categoryId, storeId, paidBy, paidOn | 0–2 expenses (must and nice-to-have), source `shopping`; returns their ids |
| `listExpensesBySource(tx, source, sourceIds)` | — | id, source id, is must, current amount, deleted |
| `findDefaultCategory(tx, key)` | — | the house's undeleted category with that default key, or null |
