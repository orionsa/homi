# Quickstart: check the import by hand

On a preview link, as House A's adult, in Hebrew and then English, at phone size and laptop width. Use made-up sheets on the preview. Your real ones belong in production only.

## Setup

1. In your Google Drive, make a spreadsheet called `Old money 2026`, with two tabs, `January 2026` and `February 2026`.
2. In each tab, type the three tables below side by side, with one empty column between them. Merge the "Home" cell over its two rows.

Columns A–D, fixed expenses:

| Area | Item | Needed | Amount |
| --- | --- | --- | --- |
| Total | | | 1,300 |
| Home | Rent | Must | 1,000 |
| (merged) | Electricity | Must | 250 |
| Extras | Music app | Nice to have | 50 |

Columns F–J, day-to-day:

| Date | Category | Details | Needed | Amount |
| --- | --- | --- | --- | --- |
| | | | | 420 |
| 3 | Super | Groceries | Must | 300 |
| 14 | Eating out | Pizza | Nice to have | 120 |

Columns L–M, summary:

| Summary | Amount |
| --- | --- |
| Salary Dana | 5,000 |
| Total income | 5,000 |
| Balance | 3,280 |

## Scenario 1: the first import (US1–US4)

1. Money → Settings → "Import from Google Sheets" → "Choose a spreadsheet". Google's own page opens and offers only spreadsheets. Cancel: nothing happened, and Homi says so.
2. Again, and choose the file. Both tabs are listed and no month is chosen. You can't continue until you choose January 2026 and its tab.
3. Three tables are shown. The first two are expenses and the third is income.
4. For the first table choose Item as the category. Rent → Housing, Electricity → Bills, Music app → Subscriptions, Super → Supermarket, Eating out → a new category "Treats".
5. Only "Salary Dana" is ticked as income, as yours.
6. Nothing is unsure, so there's no review. The preview: 5 expenses, ₪1,720; income ₪5,000. Left out, with reasons: the two tables' totals, and the two summary lines that weren't ticked. Both tables match their own totals.
7. Import. Money in January 2026 shows the same numbers; rent is on the 1st, pizza on the 14th and nice-to-have. Open one: it says it came from an import.

## Scenario 2: the next month (US5–US6)

1. Tap "Import another month", and choose February 2026 and its tab, without visiting Google again. Tables, columns, categories and the salary are already filled in. It takes under 2 minutes.

## Scenario 3: the review (US3)

1. Import January again. The screen says when it was last imported. All 6 rows are in the review as "Already in Homi?", and you can't continue before deciding. Leave: nothing changed.
2. In the sheet's January tab, change pizza to `$30`, the groceries' day to `32`, and add a row with a full date in another month. Undo January's import, then import January again: each is in the review with its reason.
3. "Import as it is" isn't offered for the pizza. Correct it to ₪110, set the groceries to day 3, and leave the third row out. The preview shows exactly that, with the third row listed as left out.
4. Open another row in the preview and change its category. Import.
5. Look at the sheet: still `$30` and `32`. In Google Sheets, File → Version history shows only your own changes.

## Scenario 4: undo

1. Add a tag to one imported expense of January, then undo January's import. It says 1 was changed. Confirm: January is as it was before, and February is untouched.
2. "Deleted" doesn't list them. The category "Treats" is still there.

## Scenario 5: privacy

1. As the house's other adult: both imports are listed. As House B: none.
2. Wait over an hour on the steps and go on: Homi asks you to choose the file again.
3. The export's connection is as it was before. Run an export and undo an import: the old sheet's version history still shows only your changes.
4. The privacy page says what Homi can read.

## Automated

`npm run check`, `npm run test:db`, `npm run test:integration -- import`, `npm run test:e2e -- import`.
