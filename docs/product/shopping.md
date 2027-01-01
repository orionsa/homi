# Shopping lists

The shopping list is shared and live, always starts from your regular items, and ends with the trip logged as an expense. Shared rules are in the [overview](00-overview.md#rules-shared-by-every-domain).

## Change log

- 2026-11-30: Created from the agreed product plan.
- 2026-12-12: Spec 005 answers: until notifications exist, "I'm going shopping" shows a live sign; lists work online only in phase 1; a quick list's trip defaults to the Supermarket category.
- 2026-12-14: After the first manual tests: only the person going shopping finishes the trip; each expense gets a description (default "קניות" and "קניות שטויות"); a trip of ₪0 can't be finished; history's list filter offers every list and applies on choosing.
- 2026-12-31: Several items can be added at once, one per line; a group given to an item is remembered (spec 014).
- 2026-12-31: Text typed into a list that ends stays on screen, to copy (spec 014, AC-3.6).

## Kinds of list

- **Recurring lists.** Supermarket is the main one, shown first. More can be added (Superpharm, a hardware store), each with its own regular items and default expense category.
- **Quick lists (השלמות).** Created on the spot for a short trip ("eggs and milk"). They don't start from regular items, have a single cycle, and are archived once done. Their trip goes to the Supermarket category unless changed when finishing.

## Regular items (per recurring list)

- Name, group (dairy, vegetables, cleaning...) and an optional default quantity.
- Optionally marked **not-must** (sweets, snacks). This doesn't split the price; it reminds you which part of the receipt counts as not-must.
- Edited any time in the list's settings.

## The cycle of a recurring list

1. A new current list starts with all the regular items on it.
2. During the week, anyone adds items (with an optional quantity or note) or removes items not needed this time. It updates live on every phone. Past items are suggested as you type. Several items can be typed or pasted at once, one per line, with a number at the start or end as the quantity; an item already on the list gets the new quantity. Each item gets the group the house last gave it, or "Other" until someone gives it one. Changes need a connection: a change that couldn't be saved says so and can be tried again. If a list ends while someone is typing into it (a quick list is finished, or a list is deleted), the screen says so and still shows what they typed, to copy. (Working offline and syncing later isn't planned yet.)
3. "I'm going shopping" notifies the other adults so they can add last-minute items. Until notifications exist, the list and the home screen show "<name> is going shopping" instead, until the trip ends or they cancel it.
4. **Shopping mode:** big checkboxes, items grouped by type. Checked items move down into an "in the cart" section.
5. **Finish shopping:** only the person who tapped "I'm going shopping" can finish, so tap it first.
    - Pick the store from the house's store list, or add a new one ([finance.md](finance.md#stores)).
    - Enter the **must** amount and the **not-must** amount by hand (either can be 0, but not both).
    - Each expense has a description, starting on "קניות" (must) and "קניות שטויות" (not-must), and can be changed.
    - The app creates the expense(s) in the list's category (Supermarket by default), with you as payer and today's date ([finance.md](finance.md#expenses)).
6. **Items left unchecked:** the app asks whether to add them to the next list.
7. The list is archived and a new current list starts from the regular items, plus any carried-over items.

## History

Past trips show the date, store, items and amounts. They can be filtered by any list, quick lists included; choosing a list shows its trips at once.

## Stores

The finance dashboard shows spending per store and the average per trip ([finance.md](finance.md#dashboard)). Comparing actual prices needs item prices, which is phase 2.

## Phase 2

- "Do the shopping" as a task linked to a list.
- Item prices and real store price comparison.
