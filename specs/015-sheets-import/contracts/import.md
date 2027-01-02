# Contracts: pages, actions and module functions

## Addresses

All behind the `finance` and `import` switches, for adults and admins. Anyone else gets "not found".

| Address | What |
| --- | --- |
| `/money/settings` | New row "Import from Google Sheets" |
| `/money/import` | "Choose a spreadsheet", and the list of imports with Undo |
| `/google/connect?for=import` | Goes to Google's file chooser |
| `/google/callback` | As today; for an `import` visit it sets the cookie and goes to `/money/import/new`. Cancelled, refused, no file or more than one: `/money/import?connect=cancelled` |
| `/money/import/new` | The steps. Without a valid cookie, back to `/money/import` with "Choose the spreadsheet again" |

Without the Google settings, `/money/import` says it isn't set up, and the list and Undo still work.

## The steps on `/money/import/new`

| Step | Shows | Next when |
| --- | --- | --- |
| 1. Month and tab | The spreadsheet's name; the month and year, empty until chosen, with "already imported on..." if it was; the tabs, one to choose | Both are chosen |
| 2. Tables | Each table found, with its titles and first rows; expenses, income or not to import; columns | Every table to import has what it needs |
| 3. Categories | Each old name with its rows and sum, and its category. Then must or nice-to-have values, income lines, and the payer | Every name is answered |
| 4. Review | The unsure rows by reason, what the sheet says in each, and for each: import as it is, correct, leave out; the same for a whole group. Skipped when there are none | Every row has a decision |
| 5. Preview | The month's totals, its rows (each can be corrected or left out), rows left out and why, sheet totals | At least one row |
| Done | What was imported, "Import another month", "Finish" | |

The chosen month is written on every step, and on the Import button.

On a phone, a table is shown as one card per column, with its title and three example values, instead of a wide grid. Answers known from before are filled in, and a step with nothing left to answer says so and can be passed with one tap.

## Server actions (`money/import/actions.ts`)

Every input is checked with Zod. An action that can be refused returns `{ ok: true, ... }` or `{ ok: false, problem }`, where `problem` is a key in the message files.

The page also sends the id of the spreadsheet it shows. It's only compared with the cookie's: if another one was chosen in a second window, the answer is `otherFile`. What's read and saved always comes from the cookie.

| Action | Input | Result | Refusals |
| --- | --- | --- | --- |
| `readTab` | spreadsheet id, tab id | the tab's cells and merges | `ended`, `gone`, `tooBig`, `unavailable`, `otherFile` |
| `loadAnswers` | old names by kind | every remembered layout, and the names' matches; the house's categories and adults as they are now | |
| `findRepeats` | month | counts by category and amount; and by member and amount; when the month was last imported | |
| `importRows` | `ImportInput`, with the spreadsheet's id to compare | counts; the cookie stays, for "Import another month" | `ended` and `otherFile`; money's own, which save nothing: `category-gone` (with names), `invalid-member`, `too-many-categories`, `name-taken`, `too-many-rows`, `month-not-over`, `too-old`, `import-undone`, `invalid` |
| `leaveImport` | the month, after an import | clears the cookie ("Finish", or leaving) and goes to that month, or to the import's first screen | |
| `undoImport` | import id | | `not-found` |

## Module `google`

```ts
// client
chooseSpreadsheetAddress(settings, { redirectUri, state, verifier }): string
GoogleClient.exchangeForVisit(code, verifier, redirectUri): Promise<{ accessToken; expiresAt; allowed }>

// client/sheet-reader.ts: all the import can do with a chosen file. GET requests only.
SheetReader.listTabs(accessToken, fileId): Promise<{ name; tabs: { id; title; hidden }[] }>
SheetReader.readTab(accessToken, fileId, tabId): Promise<SheetTab>

// rules: the cookie's value
sealVisit({ accessToken, fileId, memberId, expiresAt }, key): string
openVisit(value, { memberId, now }, key): { accessToken; fileId } | null
```

`ConnectPurpose` gains `import`. No command, table or audit entry. The import's actions never get `GoogleClient`, which can write ([research R12](../research.md#r12-never-writing-to-a-chosen-sheet)).

## Module `finance`

```ts
importMoney(tx, input: ImportInput): Promise<ImportResult>
undoImport(tx, importId): Promise<void>        // a second one does nothing; another house's is `not-found`
listImports(tx): Promise<ImportSummary[]>        // newest first, undone ones included, with "changed since"
getImportAnswers(tx, asked): Promise<ImportAnswers>
findImportRepeats(tx, month): Promise<ImportRepeats & { lastImportedAt }>
```

`ImportInput`:

| Field | Rule |
| --- | --- |
| `id` | uuid made by the page |
| `spreadsheet` | `{ fileId, name }`; the action takes `fileId` from the cookie, not from the page |
| `month` | the chosen month: over, and within 120 months |
| `payerId` | an active adult |
| `newCategories` | `{ ref, name }[]`; each needed by an expense, and at most 24 in the house |
| `expenses` | `{ amount, day, category: { id } or { ref }, isMust, description }[]` |
| `incomes` | `{ amount, memberId or null, description }[]` |
| `layouts` | `{ titles, kind, columns }[]`, the tables' answers to remember |
| `matches` | the names' answers: `{ kind: "category", oldName, to: "skip" or { id } or { ref } }`, `{ kind: "must", oldName, isMust }`, `{ kind: "income", oldName, to: "skip" or { memberId } }` |

`getExpense` and the income queries also say that a row came from an import. `listDeleted`, `restoreExpense` and `restoreIncomeEntry` follow [research R8](../research.md#r8-undo).

## Pure functions (`src/lib/sheet-import/`)

| Function | Does | Criteria |
| --- | --- | --- |
| `findTables(tab)` | Tables, titles, merged values | AC-1.3, AC-1.7 |
| `findKnownTables(tab, known)` | The same, as corrected in an earlier import | AC-6.1 |
| `suggestColumns(table)` | Kind and columns from titles | AC-1.4 |
| `dateOrders(cells, month)`, `readDay(cell, month, orders)`, `readAmount(cell)` | Which way round a column's dates are; one cell's value, or why it's unsure | AC-1.5, AC-1.6, AC-3.4 |
| `readRows(tables, month)` | Every row with something in it, read once by its columns | AC-3.2, AC-3.3 |
| `oldCategories(rows)`, `incomeLines(rows)`, `mustValues(rows)` | Distinct names with rows and sums | AC-1.8, AC-2.1, AC-2.4, AC-4.1 |
| `suggestMust(value)` | Must or nice-to-have, where clear | AC-1.8 |
| `matchRows(rows, matches)`, `markRepeats(rows, repeats)` | The rows with their matches, and the likely repeats marked | AC-3.7 |
| `findUnsure(rows)` | The review's groups | AC-3.9 |
| `applyDecision(row, decision, month)` | Import, correct or leave out; refuses an invalid amount or day | AC-3.10, AC-3.11 |
| `buildPreview({ tables, month, matches, repeats, decisions })` | Rows to import, rows left out with reasons, rows still undecided, totals | AC-3.1 to AC-3.3, AC-3.6, AC-3.8 |

An income table's totals are listed as lines too, never ticked by themselves: only the adult knows whether "Total salaries" is the one line to import (AC-3.3, AC-4.1).
