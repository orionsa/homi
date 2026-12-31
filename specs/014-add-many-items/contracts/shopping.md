# Contracts: shopping module, action and component

Extends spec 005's [shopping-module.md](../../005-shopping/contracts/shopping-module.md).

## Module

| Function | Input | Does | Covers |
| --- | --- | --- | --- |
| `addItems(tx, input)` **new** | `tripId`, `lines` (text, 1–100 after dropping empty ones) | adds or updates them all, or throws and changes nothing | AC-1.3–1.5, 2.1–2.3, 3.1–3.5 |
| `addItem(tx, input)` | unchanged | the group now follows research R4 | AC-1.6, 2.4 |
| `updateItem(tx, input)` | unchanged | a group also reaches a regular item under "Other" | AC-2.5 |
| `suggestItems(tx, listId, text)` | unchanged | the group now follows research R4 | AC-1.6 |

`addItems` returns:

```ts
type AddedItems = {
  added: TripItem[];
  /** Already on the list; the line's quantity replaced theirs. */
  updated: TripItem[];
  /** Already on the list and left as they were. */
  unchanged: TripItem[];
};
```

A name given on several lines counts once.

**Refusals** (`ShoppingError`): `not-found`, `not-current`, and two new codes: `line-too-long` with the line's text, and `too-many-lines`. Each has a text in "shoppingErrors", he and en.

In `src/lib/item-lines.ts`, for the field and the command: `itemLines(text)` (the lines that aren't empty) and `readLine(line)` (name and quantity by the number rule alone).

## Action

`addItemsAction(listId, { tripId, lines })` in `shopping/lists/[id]/actions.ts`, like `addItemAction`: release switches, session, one transaction, `revalidateShopping()`. It returns the three counts, plus the existing item's id when a single line was left unchanged (AC-3.2), or `{ error: { code, line? } }`.

## Component

`SuggestingTextArea` in `@/ui`. It knows nothing about shopping.

| Prop | Meaning |
| --- | --- |
| `label`, `hint`, `error` | as `TextArea` |
| `value`, `onChange` | the whole text |
| `suggestions`, `onPick` | names for the current line; what to do with a tapped one is the screen's choice |
| `onLineChange` | the line the cursor is on, to load suggestions |
| `submitLabel`, `onSubmit`, `submitDisabled`, `busy` | the button under the field |

## Texts (he and en)

- The button: "Add" with nothing typed (disabled), "Add 1 item", "Add {count} items".
- The message: "{count} added", "{count} updated", "{count} already on the list", only the parts that aren't 0, joined with " · ". In "+", after the list's name: "In Supermarket: 2 added". A tapped suggestion there still says "Added to {list}: {name}".
- Errors, under the field: "Too long (up to 60 characters): {line}" (the line's first 40 characters) and "Up to 100 items at a time."
