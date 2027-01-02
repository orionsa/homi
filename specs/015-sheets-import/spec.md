# Feature Specification: Import past months from Google Sheets

**Feature Branch**: `015-sheets-import/spec`

**Created**: 2027-01-01

**Status**: Approved by the product owner on 2027-01-02, with every "default assumed" point accepted. Revised the same day at their request (one month per import, a review of unsure rows, never writing to a sheet); the revision was approved on 2027-01-02 too

**Input**: User description: "Import of past months from Google Sheets (phase 2, item 3): a step-by-step matcher. Pick the sheet, say which column is the amount, the category and the date, map old category names to the app's categories, preview before saving."

**Sources**: [overview, Data portability](../../docs/product/00-overview.md#data-portability), [finance.md](../../docs/product/finance.md), [privacy.md](../../docs/product/privacy.md), [spec 003](../003-money/spec.md) (expenses, income, categories), [spec 011](../011-sheets-export/spec.md) (the Google Drive connection), [constitution](../../.specify/memory/constitution.md).

## Overview

Before Homi, the house kept its money in Google Sheets. This spec lets an adult bring those months in, so the trend, the year view and "same month last year" have history to show.

It works in steps: **choose the spreadsheet → choose the month and the tab → say what each table is → match the columns → match the categories → review the unsure rows → check the preview → import**. Nothing is saved before the last step, and a whole import can be undone.

**One import brings in one month.** The adult chooses which; Homi never works it out from the sheet. A year is 12 imports, and the answers are remembered from one to the next.

It imports expenses and income, into a month that is already over. **The old spreadsheet is only read. Homi never changes it, in any situation** (AC-7.5).

### The sheets it's built for

The house's old sheets have one month in each tab or file, with up to three tables side by side (the examples here are made up):

| Table | Columns | What it becomes |
| --- | --- | --- |
| **Fixed expenses** | Area (one merged cell beside several rows), item, how necessary, amount, more info. No date. | Expenses on the first of the chosen month |
| **Day-to-day expenses** | Day of the month (only "14"), category, details, how necessary, amount | Expenses on that day of the chosen month |
| **Summary** | A label and an amount: salaries mixed with totals and the balance | Income, only for the lines the adult ticks |

Each table's total is at its top, sometimes with no label. A simple sheet, with one table and full dates, works with the same steps.

## Clarifications

### Session 2027-01-01

- Q: What do the old sheets look like? → A: The product owner shared a picture of one: see [The sheets it's built for](#the-sheets-its-built-for).
- Q: Is income imported too? → Yes: the sheets hold it, and without it every imported month would look like a loss. *(default assumed; confirm or change)*
- Q: What if a month already has money in Homi? → Likely repeats are marked and left out unless the adult ticks them; everything else is imported. *(default assumed; confirm or change)*

### Session 2027-01-02

- Q: Can Homi ever change an existing sheet? → A: No, never, in any situation (AC-7.5).
- Q: What about rows Homi isn't sure of? → A: They need a review (AC-3.7, AC-3.9, AC-3.10). That it happens before saving, and what counts as unsure, is Claude's proposal, approved with the revision.
- Q: How many months in one import? → A: One. The adult sets the month when importing, and it isn't worked out from the sheet (AC-1.5).

Everything marked *(default assumed; confirm or change)* is a proposed answer the product docs don't give.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Bring in a spreadsheet of past expenses (Priority: P1)

An adult opens Money → Settings → "Import from Google Sheets" and chooses an old spreadsheet, January 2026 and the tab that holds it. Homi shows the three tables it found. The adult says two are expenses and one is income, checks the columns and categories, decides about three unsure rows, looks at the preview and taps "Import 41 expenses and 2 incomes". January is now in the year view.

**Why this priority**: It's the feature itself.

**Independent Test**: Import a sample spreadsheet with known totals, and compare the month's total and each category's total with it.

**Acceptance Scenarios**:

1. **AC-1.1** — **Given** an adult, **When** they start an import, **Then** they choose one spreadsheet from their own Drive on Google's own screen, and Homi can read that one and no other file they haven't chosen. It works with or without the export's connection, and doesn't create or change one. *(refined with the plan, approved 2027-01-02)*
2. **AC-1.2** — **Given** a chosen spreadsheet, **When** it has several tabs, **Then** the adult chooses the one that holds the month. With only one tab, it's already chosen. *(revised 2027-01-02)*
3. **AC-1.3** — **Given** a tab with several tables side by side, **When** it's read, **Then** Homi shows each table it found with its first rows, and the adult says whether it's expenses, income or not to import. If Homi found a table wrongly, the adult can correct its columns and its title row.
4. **AC-1.4** — **Given** an expenses table, **When** the adult matches columns, **Then** they say which is the amount and the category (both needed), and the date, description and must or nice-to-have (optional). One column can be both the category and the description. Homi suggests answers from the titles, in Hebrew and English.
5. **AC-1.5** — **Given** an import, **When** it starts, **Then** the adult must choose its month and year. Nothing is chosen or suggested from the sheet. Only months that are over can be chosen, up to 10 years back. If that month was imported before, the screen says so. Everything in the import goes into the chosen month: a day number ("14") is that day, and a row with no date gets the first. *(revised 2027-01-02)*
6. **AC-1.6** — **Given** a cell with a full date, **When** it's read, **Then** only its day is used. If the date can be read in two ways (03/04), the other dates in its column say which way it's written, and the reading that fits the chosen month is used. If no reading fits it, or only the unusual one (month first) fits and nothing in the column says so, the row goes to the review (AC-3.9). *(revised 2027-01-02; the part about the column was added while building, so that a table of a whole year isn't read into one month: confirm in the pull request)*
7. **AC-1.7** — **Given** a merged cell beside several rows (an area such as "Housing"), **When** it's in a matched column, **Then** its value counts for every row it covers.
8. **AC-1.8** — **Given** a must or nice-to-have column, **When** it's matched, **Then** each different value in it ("הכרחי", "לא הכרחי", "מותרות") is listed once and set to must or nice-to-have, suggested where the meaning is clear. An empty cell, or a table without this column, means must.
9. **AC-1.9** — **Given** a finished preview, **When** the adult taps Import, **Then** every included row is saved with its exact amount, date, category and description, or, if anything fails, none is and the screen says so.
10. **AC-1.10** — **Given** an imported expense or income, **When** it's opened, **Then** it's an ordinary one that can be changed or deleted (and an expense tagged or refunded), and it shows that it came from an import. A fixed expense doesn't become a recurring bill.
11. **AC-1.11** — **Given** the import, **When** the adult sets it up, **Then** they choose one payer for all its expenses (default: me). *(default assumed; confirm or change)*

---

### User Story 2 - Match the old categories (Priority: P1)

The old sheets say "סופר/פארם" and "דלק/רכב"; they become Supermarket and Car. In the fixed expenses, the area "Housing" mixes rent with electricity, so the adult matches by item instead: rent goes to Housing, electricity to Bills.

**Why this priority**: Every expense needs one of the house's categories, and old names rarely match.

**Independent Test**: Import a sheet with five old names, two of them going to one category, one to a new category and one left out.

**Acceptance Scenarios**:

1. **AC-2.1** — **Given** the column matched as the category (such as the area or the item), **When** the adult reaches this step, **Then** each different old name is listed once, ignoring case and extra spaces, with how many rows and how much money it has.
2. **AC-2.2** — **Given** an old name equal to one of the house's categories, **When** it's listed, **Then** it's already matched, and can be changed. Other names are never guessed.
3. **AC-2.3** — **Given** an old name, **When** the adult matches it, **Then** they can pick any of the house's categories (hidden ones too, marked as hidden), create a new one, or choose "Don't import". The house's limit of 24 categories still applies, and the screen says so when it's reached.
4. **AC-2.4** — **Given** rows with no category, **When** they're listed, **Then** they appear as "No category" and are matched like any other name.
5. **AC-2.5** — **Given** a new category chosen here, **When** the import isn't completed, **Then** the category isn't created.

---

### User Story 3 - Review what's unsure, and see what will happen first (Priority: P1)

Homi isn't sure about three rows: two have an unreadable amount, and one looks like an expense already in Homi. The adult types one amount and leaves the other two out. The preview then says: 41 expenses and 2 incomes in January 2026, and lists the rows that stay out.

**Why this priority**: Hundreds of wrong expenses would be worse than none.

**Independent Test**: Preview a sheet holding every kind of problem row, and compare the list with what's expected.

**Acceptance Scenarios**:

1. **AC-3.1** — **Given** matched columns and categories, and a finished review, **When** the preview opens, **Then** it shows the chosen month's expenses, income and what's left, and every row. Nothing is saved yet. *(revised 2027-01-02)*
2. **AC-3.2** — **Given** rows that won't be imported, **When** the preview opens, **Then** they're listed with their row number and reason: no amount, zero, a total, a category or line set to "Don't import", or left out in the review. *(revised 2027-01-02)*
3. **AC-3.3** — **Given** a row that says it's a total (סה״כ, "Total"), or one at the top of a table that has an amount and nothing else, **When** the preview opens, **Then** it's left out and listed as a total. An amount with nothing else anywhere lower goes to the review. *(revised 2027-01-02)*
4. **AC-3.4** — **Given** amounts written in different ways ("₪1,250.50", "1250.5", "1,250 ש״ח"), **When** they're read, **Then** they're the same amount, to the agora.
5. **AC-3.5** — **Given** the preview, **When** the adult goes back a step, **Then** their earlier answers are still there. Leaving the import asks first, and then saves nothing.
6. **AC-3.6** — **Given** a description over 200 characters, **When** it's imported, **Then** it's shortened to 200, and the preview says how many were shortened. *(default assumed; confirm or change)*
7. **AC-3.7** — **Given** a row with the same month, category and amount as an expense already in Homi (bill payments included), or the same month, member and amount as an income, **When** the rows are checked, **Then** it goes to the review as "Already in Homi?". Each one in Homi marks only one row. Rows that repeat within the sheet itself aren't marked. *(revised 2027-01-02)*
8. **AC-3.8** — **Given** a table with a total of its own, **When** the preview opens, **Then** it shows the sheet's total beside the sum of the rows read from that table, and points out a difference. A difference doesn't stop the import. *(default assumed; confirm or change)*
9. **AC-3.9** — **Given** rows Homi isn't sure about, **When** the categories are matched, **Then** a review lists them before the preview, grouped by reason, each with what the sheet says: an unreadable amount, a negative one, another currency, an impossible day (31 in a 30-day month), a full date in another month, an amount with nothing else, "Already in Homi?". With none, the step is skipped. *(added 2027-01-02)*
10. **AC-3.10** — **Given** the review, **When** the adult decides about a row, **Then** they import it as it is (only if it has a valid amount and day), correct its amount, day, category, description or must or nice-to-have, or leave it out. One tap can decide for a whole group. The adult can't continue until every row has a decision, so an unsure row is never imported by itself. Corrections stay in Homi; the sheet isn't touched. *(added 2027-01-02)*
11. **AC-3.11** — **Given** the preview, **When** the adult opens any other row, **Then** they can correct it or leave it out in the same way. *(added 2027-01-02)*

---

### User Story 4 - Bring in income too (Priority: P2)

The summary table lists "Salary – Dana" and "Salary – Omer" among totals and a balance. The adult ticks the two salaries and says whose each one is.

**Why this priority**: Expenses alone already show past spending, but "what's left" needs income.

**Independent Test**: Import a summary table with two salaries, a total and a balance; only the salaries become income.

**Acceptance Scenarios**:

1. **AC-4.1** — **Given** a table marked as income, **When** it's matched, **Then** the adult says which column is the label and which is the amount, and each different label is listed once. None is ticked until the adult ticks it.
2. **AC-4.2** — **Given** a ticked label, **When** it's matched, **Then** the adult picks the member it belongs to (default: me).
3. **AC-4.3** — **Given** ticked lines, **When** they're imported, **Then** each becomes a one-off income in the chosen month, dated the first, with the label as its description. It doesn't start a recurring income. A ticked line with no amount adds nothing.

*(the whole story: default assumed; confirm or change)*

---

### User Story 5 - Undo an import (Priority: P2)

The adult sees that they matched "רכב" to Housing. They open the list of imports, undo this one, and import again.

**Why this priority**: Without it, a mistake means deleting hundreds of rows one by one.

**Independent Test**: Note the totals, import, undo, and compare the totals.

**Acceptance Scenarios**:

1. **AC-5.1** — **Given** past imports, **When** any adult opens the import screen, **Then** each is listed with its spreadsheet's name, who imported it, when, its month, and how many expenses and incomes.
2. **AC-5.2** — **Given** an import, **When** any adult undoes it, **Then** Homi asks first, all of its expenses and incomes that are still there are removed together, and every total is as it would be without them. *(any adult, at any time: default assumed; confirm or change)*
3. **AC-5.3** — **Given** some of them were changed, tagged or refunded since, **When** undo asks, **Then** it says how many, and that they will be removed too, with their refunds. *(default assumed; confirm or change)*
4. **AC-5.4** — **Given** an undone import, **When** the adult opens "Recently deleted", **Then** they aren't listed there one by one; to get them back, they import again. Categories created by it stay. *(default assumed; confirm or change)*

---

### User Story 6 - The next month is quicker (Priority: P2)

January is done. The adult taps "Import another month", chooses February and its tab, and the tables, columns, categories and salaries are already filled in.

**Why this priority**: A year is 12 imports, and answering everything again for each would be tiring.

**Independent Test**: Import one month, then a second with the same column titles and one new category name: only the new name needs an answer.

**Acceptance Scenarios**:

1. **AC-6.1** — **Given** an earlier import in the house, **When** a tab with the same column titles is chosen, **Then** the tables and columns are filled in the same way, and can be changed.
2. **AC-6.2** — **Given** old category names matched before, **When** they appear again, **Then** they have the same match, including "Don't import". The same goes for must or nice-to-have values, and for income labels with their member. If that category was deleted or that member left since, it has to be matched again.
3. **AC-6.3** — **Given** a finished import, **When** the adult taps "Import another month", **Then** they choose the next month and tab from the same spreadsheet without choosing the file again, while the access lasts (about an hour). They can also choose another spreadsheet. *(added 2027-01-02)*

---

### User Story 7 - Privacy and access (Priority: P1)

**Why this priority**: The old spreadsheet is the adult's private file.

**Independent Test**: Try the import as a kid, as another house, and with a file that was never chosen.

**Acceptance Scenarios**:

1. **AC-7.1** — **Given** a member who isn't an adult or admin, or someone from another house, **When** they try any part of the import, **Then** they can't.
2. **AC-7.2** — **Given** an import that was finished or left, **When** it ends, **Then** Homi keeps only the expenses and incomes, the import's details in AC-5.1 and the answers in AC-6.1 and AC-6.2. Other rows and columns aren't kept.
3. **AC-7.3** — **Given** access that ran out (after about an hour) or was removed, or a spreadsheet that was deleted, **When** the adult tries to read it, **Then** the screen says so and lets them choose again. Homi's server saves no lasting access for an import, and what was imported isn't affected by later changes in Google. *(refined with the plan, approved 2027-01-02)*
4. **AC-7.4** — **Given** the feature's release, **When** someone reads the privacy page, **Then** it says that Homi can also read a spreadsheet the adult chooses to import. Today it says Homi can use only files it created.
5. **AC-7.5** — **Given** a spreadsheet chosen for an import, **When** anything happens in Homi (importing, correcting a row, failing, undoing, exporting, disconnecting, deleting money), **Then** Homi never changes, renames, moves or deletes it. The export writes only to spreadsheets Homi itself created. *(added 2027-01-02, asked for by the product owner)*

### Edge Cases

- **More than 1,000 rows to import in one month**: it says so, and nothing is imported.
- **The same month again**: the screen says when it was last imported (AC-1.5); its rows then come up in the review (AC-3.7).
- **One table that holds a whole year**: the rows of other months come up in the review as one group, and can be left out with one tap.
- **A wrong month was chosen**: undo the import and import again.
- **Empty rows**, including ones that hold only an unused drop-down: they're ignored and not listed.
- **A longer table beside a shorter one**: each ends at its own last row.
- **A fixed expense whose amount is an average** ("water (average)"): it's imported as written, as a real expense.
- **Formulas**: their result is read, as the sheet shows it. A cell showing an error is an unreadable amount.
- **The spreadsheet changes between the preview and Import**: what was previewed is what's imported.
- **Two adults import at the same moment**: both succeed, each as its own import.
- **The other adult deletes or changes a matched category meanwhile**: nothing is imported, and that name has to be matched again.
- **A spreadsheet made by Homi's own export**: it isn't treated specially; its expected and estimated amounts aren't told apart. Homi's own copy keeps being updated by the export if that's on, because Homi made it.
- **An Excel file in Drive**: it isn't offered; the adult saves it as a Google Sheet first.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: An adult MUST be able to import expenses from a spreadsheet they choose in their own Google Drive, including several tables in one tab (AC-1.1 to AC-1.11).
- **FR-002**: Homi MUST have access only to the spreadsheets the adult chose and those it created, and MUST NEVER change a chosen one (AC-1.1, AC-7.5).
- **FR-003**: Every old category name MUST be matched or left out by the adult before importing (AC-2.1 to AC-2.5).
- **FR-004**: The preview MUST show everything that will and won't be imported, with reasons, before anything is saved, and every row Homi isn't sure about MUST be decided by the adult first (AC-3.1 to AC-3.11).
- **FR-005**: An import MUST be saved whole or not at all (AC-1.9).
- **FR-006**: An import MUST hold exactly one month, chosen by the adult, that is over in the house's time zone and at most 10 years back, the limit of the export (AC-1.5).
- **FR-007**: An import MUST NOT send notifications or budget alerts.
- **FR-008**: The adult MUST be able to import income lines they tick (AC-4.1 to AC-4.3).
- **FR-009**: Any adult MUST be able to undo a whole import (AC-5.1 to AC-5.4).
- **FR-010**: The answers MUST be remembered for the house (AC-6.1 to AC-6.3).
- **FR-011**: Only adults and admins of the house MUST be able to import, see imports or undo them (AC-7.1).
- **FR-012**: The feature MUST stay behind its own release switch until the product owner turns it on, and every screen MUST work in Hebrew and English, from a phone to a computer.

### Key Entities

- **Import**: one completed import: the spreadsheet's name, its month, who, when, how many expenses and incomes, and whether it was undone.
- **Table answers**: for the house, what each table was and which column titles held the date, amount, category, description and must or nice-to-have.
- **Value matches**: for the house, what each old category name, must or nice-to-have value and income label became.
- **Expense** and **one-off income**: as in spec 003, with a new "Came from": an import.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The first month of a sheet like the ones above (about 100 rows) is imported in under 10 minutes, and the next month in under 2.
- **SC-002**: After an import, the month's expenses and income and each category's total equal the included rows of the spreadsheet, to the agora.
- **SC-003**: Every row of the chosen tab's expense and income tables is accounted for in the preview: imported, or listed with a reason. Only empty rows aren't listed.
- **SC-004**: After an undo, every month's totals equal those from before the import.
- **SC-005**: The preview of 500 rows appears within 5 seconds on an ordinary connection.
- **SC-006**: After any use of the import, the chosen spreadsheet is exactly as it was.

## Out of Scope

- Several months in one import, working out the month from the sheet, the current month and future months, creating recurring bills or recurring income, budgets, refunds (a negative amount goes to the review, and can't be imported as it is), and tasks, events, shopping or documents.
- Columns for payer, payment method, store, tags and "more info" notes. They can be set on an expense afterwards.
- Files that aren't Google Sheets, and pasted text.
- Keeping Homi up to date with a spreadsheet that still changes.
- Converting amounts from other currencies.

## Assumptions

- It uses the same Google permission as the export, "only files used with Homi": choosing a file adds it to them. It's free and needs no extra Google review (plan, research R1). Google has no read-only version of this permission, so its screen also mentions editing; that Homi only reads is Homi's own rule, enforced in its code and tests (research R12).
- Choosing a file happens on Google's own page. The plan lists any setup the product owner has to do in Google Cloud.
- Importing happens only when an adult does it; there's no scheduled job.
- What was imported is included in the export, like any other money.
- Examples and test sheets are made up; the house's real sheets never go in the repository, which is public.
- The product docs (finance.md, privacy.md) are updated with the tasks that build this.
