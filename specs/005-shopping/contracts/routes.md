# Contract: routes

Addresses added or changed by spec 005. Earlier route contracts still hold for everything else.

- **Gated:** when `shopping` or `finance` is off in production, the address answers "page not found", and the menu entry and the quick-add kind aren't shown (R10, AC-8.4).
- **Member:** signed in with an active membership; every shopping page is open to admins and adults alike (AC-8.1). Kids have no login.
- **Live:** the screen refreshes by itself when the list changes on another phone (R2).

| Route | Who | Gated | Live | Behaviour | Covers |
| --- | --- | --- | --- | --- | --- |
| `/` | Member | Partly | Yes | Spec 006's home, plus "<name> is going shopping" (or "You're going shopping" with "Not going after all") while a trip has a shopper, and "Shopping" in the setup checklist for admins until it's done. | AC-6.1, 6.2, 7.3 |
| `/shopping` | Member | Yes | Yes | The house's lists: Supermarket first, then the other recurring lists, then open quick lists, each with its number of items and the going-shopping sign. "+ Quick list", History, Shopping settings. | AC-1.1, 4.1 |
| `/shopping/lists/[id]` | Member | Yes | Yes | The current list grouped by type (AC-3.3 order), with the number of items. Add field with suggestions; each item opens a sheet for quantity, note and group; remove with "Undo". Buttons: "Shopping mode", "I'm going shopping", "Finish shopping" (when something is checked), the list's settings (recurring) or "Delete" (quick). | AC-1.2–1.8, 3.3, 4.2, 4.4, 6.1 |
| `/shopping/lists/[id]/shop` | Member | Yes | Yes | Shopping mode: large checkboxes by group, "not-must" marked, "In the cart" below; add field; "Finish shopping". | AC-2.1–2.3 |
| `/shopping/lists/[id]/finish` | Member | Yes | No | The finish form: store (pick or type a new one), must and not-must amounts, the category (shown for recurring lists; a choice for quick lists, Supermarket first; a choice when the list has none), payer (you) and today. Then, when items are unchecked, the carry-over choice, all ticked (for a quick list: whether to add them to a recurring list, which one). Both amounts 0 asks to confirm. Already finished: a message and a link to the new list. | AC-2.4–2.7, 2.9, 4.3 |
| `/shopping/lists/[id]/settings` | Member | Yes | No | A recurring list: name, category, regular items (add, change, mark not-must, reorder, remove), "Delete list" (not for Supermarket). | AC-3.1, 3.2, 3.5, 3.6 |
| `/shopping/lists/new` | Member | Yes | No | Add a recurring list: name and category. | AC-3.4 |
| `/shopping/quick/new` | Member | Yes | No | Add a quick list: an optional name. | AC-4.1 |
| `/shopping/settings` | Member | Yes | No | The order of the recurring lists, "Add list", and "Deleted" (lists and quick lists, with "Restore"). | AC-3.5, 3.6, 4.4 |
| `/shopping/history?list=` | Member | Yes | No | Finished trips of every list, newest first, filterable by list: date, store, who, must, not-must, total (money's current amounts). | AC-5.1, 5.4 |
| `/shopping/trips/[id]` | Member | Yes | No | One finished trip: the above, bought and not-bought items, links to its expenses, "changed in money" or "deleted in money" where it applies. | AC-5.2, 5.3 |
| `/shopping/add?list=` | Member | Yes | No | Quick add from "+": the add field with suggestions for the Supermarket list (or the list given), with a list picker. `?back=` as in money. | AC-1.9 |
| `/setup/shopping` | Admin | Yes | No | The "Shopping" setup step: suggested items by group, none ticked; tick, add your own, change group or quantity; Save or Skip. | AC-7.1, 7.2 |
| `/money/expenses/[id]` | Member | (finance) | No | For an expense with source `shopping`: "came from: shopping trip", linking to `/shopping/trips/<id>` (only while `shopping` is released). | AC-2.8 |
