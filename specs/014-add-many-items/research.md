# Research: Add many shopping items at once

Decisions for [plan.md](plan.md), from reading the code on 2026-12-31.

## R1. One command for a whole list

- **Decision**: a new `addItems(tx, { tripId, lines })`. The field sends its non-empty lines as text; the server reads them.
- **Why**: AC-3.5 wants all or nothing, which needs one transaction. One call also costs far less processor time than one per item.
- **`addItem` stays** for a tapped suggestion (AC-1.6), which names one exact item.
- **Alternatives**: calling `addItem` for each line from the phone (slow, and it can stop halfway); calling it in a loop on the server (about 5 queries per item, so 500 for the longest list).

## R2. Reading a line

- **Decision**, for each line, after tidying spaces as `normalizeName` does:
  1. If the last word is a whole number from 1 to 999 and something is left, that's the quantity.
  2. Otherwise, the same for the first word, unless the word after it is a weight or volume: kg, g, gr, l, ml, kilo, gram(s), liter(s), litre(s), and ק״ג, קג, קילו, גרם, ג׳, ליטר, ל׳, מ״ל, with either kind of quote mark.
  3. Otherwise it's all name.
  4. If a number was found, the whole line is a name the house knows, and the rest of the line isn't, the whole line is the name.
- **"Knows"** means a regular item of this list or an item on any of the house's lists that wasn't removed, the same names the suggestions use.
- **Why step 4 looks at the rest too**: today's field saves "2 pita bread" as a name. With AC-1.5 alone, such a leftover would win for good. "7 up" keeps working, because "up" isn't an item.
- **Why the weights and volumes**: AC-1.4 keeps "1 kg tomatoes" as a name. By the number alone it would become 1 of "kg tomatoes". "2 packs of rice" isn't on the list of words, so it becomes 2 of "packs of rice".
- **A suggestion picked for a line**: when its name has the whole typed line in it ("7 up" for `7 up`), the number is part of the name, not a quantity.
- **Hebrew**: the text is stored in reading order, so first and last word need no special case.
- **Where**: the number rule is a pure function with unit tests, in `src/lib/item-lines.ts` so the field can use it in the browser too; step 4 needs the database, so it's in the command.
- **Alternatives**: reading lines on the phone (it doesn't know the house's names); units such as "1 kg" (out of scope).

## R3. Saving

- **Decision**, in one transaction:
  1. Check the member, the input and that the trip is current.
  2. Read the regular items and remembered groups for all the names, one query each.
  3. Merge repeated names; the last quantity given wins (AC-3.3). Put the names in one fixed order.
  4. Insert all the items in one statement, skipping names already there.
  5. Read those already there, and change the quantity where the line gave a different one.
- **Quantity order**: the line's, else a regular item's default for a new item, else none. An item already there never gets the default (AC-3.2).
- **Two lists at once**: names are always inserted and locked in the same order, so two overlapping lists wait for each other instead of blocking each other. The database's "one name per trip" rule decides who adds a name. (Changed while building T002: the plan locked the trip's row first. Every item change already takes a shared lock on that row after locking its item, so a stronger lock here could have blocked against someone checking an item at that moment.)
- **A checked item** keeps its check: only the quantity changes (AC-3.1).
- **Live updates**: the database announces each row, but all at the commit, and phones combine announcements within 500 ms into one refresh (`live-refresh.ts`). A trigger for whole statements isn't needed.
- **Order on screen**: the database sets the time an item was added to the transaction's time, the same for the whole list, and ties are now broken by a random id. `getCurrentTrip` breaks them by name instead, so the order is steady and easy to scan. This also applies to regular items when a new list starts.
- **Alternatives**: storing a position (a migration and a rule for every other way of adding).

## R4. Remembering a group

- **Decision**: a name's group is
  1. the list's regular item's, if it isn't "Other";
  2. else that of the newest item of that name in the house, **removed ones included**, whose group isn't "Other";
  3. else "Other".
- **Why**: today the newest item decides, removed ones are ignored, and "Other" counts as a group. So removing an item, or one add under "Other", loses the group. Skipping "Other" fixes both with the data and index that exist (`trip_items_suggestions`).
- **Suggestions** use the same rule for the group they pass on, so tapping and typing agree. Removed items still aren't suggested.
- **Regular items** (AC-2.5): `updateItem` with a real group also sets it on the same list's regular item of that name when that one is "Other", in the same transaction. Otherwise the next list would start under "Other" again.
- **Limits**: plan, flagged points 3 and 4.
- **Alternatives**: a table of names and groups. It would remember "back to Other" and the latest change exactly, but needs a migration, isolation tests, filling from old items, and care in erasure. Not worth it for two rare cases; it can be added later without losing anything.

## R5. The field

- **Decision**: a new `SuggestingTextArea` in `@/ui`: a text box that grows from one line to about eight, then scrolls; the Add button under it; suggestions for the line the cursor is on, below the button.
- **Why not `Combobox`**: it's a one-line input, where pasting removes line breaks and Enter picks. Stores and tags still need that.
- **Why below the button**: `Combobox` opens its suggestions over whatever is under the field, which here is the Add button.
- **Keys**: Enter makes a new line. The down arrow on the last line moves into the suggestions, where Enter picks one and Escape leaves. Otherwise arrows move the cursor as in any text box.
- **Screen readers**: a text box tied to its list of suggestions (`aria-autocomplete`, `aria-controls`, `aria-activedescendant`); checked with the accessibility tests the other components have.
- **Suggestions**: asked for the line's name without its number, after the same 200 ms pause as today.
- **While adding**: the text stays, and is cleared only once saved (AC-3.5). A second tap is ignored. Text typed meanwhile is kept.
- **Alternatives**: teaching `Combobox` a many-lines mode (two behaviours in one component, and a risk to the money forms).

## R6. No release switch

- **Decision**: none. Shopping is already live, and tasks are ordered so nothing half-built shows: remembering groups is complete alone, the command isn't called yet, the component is only in the gallery, and the last task switches all three screens over together.
- **Why**: a switch would mean keeping two add fields and testing both, for one pull request.
- **Undoing it**: revert the last pull request. No data changes shape.
