---
description: "Tasks for spec 015 — Import past months from Google Sheets"
---

# Tasks: Import past months from Google Sheets

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/import.md](contracts/import.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution IV).
- Every acceptance criterion appears in the name of at least one automated test, with the spec number first: `"015 AC-3.10 an unsure row is never imported without a decision"` (decision #54).
- `npm run check:ac` requires a criterion's test once a ticked task lists it under **Covers**, and every criterion once all tasks are ticked.
- No manual-only exceptions. Automated tests never call Google: they use the fake Google. Real Google is the owner's check.

**Organization**: one task = one pull request on branch `015-sheets-import/<task-id>` into `main`, or a batch of consecutive tasks when the product owner calls `/batch-tasks`.

**"(… part)" in Covers**: the task builds and tests that part of the criterion, in a test that carries its id; another task does the rest.

**Release switch** (`import`, which needs `finance`): every page, address and action checks both. Off in production until the product owner turns it on; locally and on previews every switch is on.

**In every task**:
- **The chosen spreadsheet is only read** (AC-7.5, [research R12](research.md#r12-never-writing-to-a-chosen-sheet)). Nothing of the import uses `GoogleClient`'s writing functions.
- **Only made-up sheets** in code, tests, documents and pull requests. The owner's real sheet is never copied, not even its amounts.
- With a screen: only `@/ui` components, all text in he and en, logical start/end layout, 320 px to a computer, and both of spec 012's looks while both exist.

**Owner first**: nothing before T001 and T002. **After T002, the owner tries Google's chooser with real Google. T003 and later start only once it works**, so a batch stops after T002.

**Migrations**: T001 is 0050 and T003 is 0051. Spec 012's T016 also has one; whichever comes second takes the next free number.

`(shell)/` stands for `src/app/(app)/(shell)/`.

---

## Phase 1: Setup

No setup task: no new package, secret or Vercel setting.

---

## Phase 2: Choosing a file (Priority: P1) — checked with real Google first

**Goal**: an adult chooses a spreadsheet on Google's page and sees its name and tabs in Homi.

**Independent test**: quickstart scenario 1, step 1, on the preview.

- [x] T001 Add the `import` switch, the read-only sheet client, the short access and the fake chooser, in src/modules/google/client/sheet-reader.ts
  - **Blocked by**: none
  - **Covers**: AC-1.1 (round-trip part), AC-7.1 (round-trip part), AC-7.3 (access part), AC-7.5 (client part)
  - **Files**:
    - supabase/migrations/0050_import_switch.sql (new: the switch's row, off), src/lib/release-switches.ts, tests/integration/release.test.ts;
    - src/modules/google/client/sheet-reader.ts and sheet-reader.test.ts (new), client/send.ts (new: how a request is sent, moved out of http.ts so both clients share it), client/consent.ts, client/google-client.ts, client/http.ts, client/settings.ts and their tests;
    - src/modules/google/rules/visit.ts and visit.test.ts (new), rules/state.ts and state.test.ts, rules/token-crypto.ts, index.ts;
    - src/app/google/round-trip.ts, connect/route.ts, callback/route.ts (here and not in T002: the third kind of visit doesn't compile without them);
    - src/lib/sheet-import/types.ts (new: the shape of a tab and a cell, which both the module and the page use);
    - tests/fakes/google-server.ts, tests/integration/google-client.test.ts, import-visit.test.ts (new), google-access.test.ts; tests/boundaries/import-reads-only.test.ts (new: the guard);
    - docs/architecture/architecture.md (change-log line), docs/architecture/decisions.md (the redirect chooser; the short access in a cookie; the read-only client).
  - **Acceptance criteria**:
    - `SheetReader` has `listTabs` and, from T004, `readTab`, and can send only GET. It offers ordinary grid tabs and marks hidden ones ([research R3](research.md#r3-reading-the-sheet)).
    - `chooseSpreadsheetAddress` has exactly the parameters in [research R1](research.md#r1-choosing-the-spreadsheet-on-googles-own-page); `exchangeForVisit` asks for no lasting access and returns none, even if Google sends one.
    - `sealVisit` and `openVisit` follow [research R2](research.md#r2-access-for-an-hour-never-stored-on-the-server): a changed, expired or someone else's value opens as nothing, and a stored Drive token can't pass for one. A value over 3,800 characters is refused.
    - The guard fails when a file of the import (`(shell)/money/import/`, `src/lib/sheet-import/`) uses anything of the google module that can write, or calls an address itself.
    - The signed `state` of an import can be read and passed on by the code already on the fixed test address, so the chooser can be tried on a preview before it's merged.
    - The fake Google has the chooser, can cancel, refuse and expire, and keeps a list of every request with its method and file.
    - The export and the calendar connect exactly as before.
  - **Tests**:
    - Unit "015 AC-7.5 the sheet reader sends only GET requests".
    - Boundary "015 AC-7.5 the import can't reach the client that writes", with a sample file that breaks the rule.
    - Unit "015 AC-7.3 the short access ends, and is only its member's".
    - Integration "015 AC-1.1 the chosen file's access goes into the adult's own cookie, and nothing is saved", "015 AC-7.1 only an adult of the house can start or open an import"; and cancelled, no file, two files, an old `state`, a preview.
    - Unit: the chooser's address; `state` with the third purpose, and old ones still read; no token, code or file id in any log line or error.
  - **How to test manually**: nothing to see yet.
    1. On the preview, connect Google Drive in "Export to Google Sheets" and export once: it works as before.

- [x] T002 [US1] Choose a spreadsheet on Google's page and show its tabs, in src/app/google/callback/route.ts and (shell)/money/import/new/page.tsx
  - **Blocked by**: T001
  - **Covers**: AC-1.1, AC-7.1 (pages part), AC-7.3 (screen part)
  - **Files**:
    - (shell)/money/import/page.tsx, new/page.tsx, import-server.ts, actions.ts (new; `leaveImport`), (shell)/money/settings/page.tsx;
    - messages/he.json, messages/en.json ("import");
    - tests/e2e/import.spec.ts (new), look/addresses.ts, look/every-screen.spec.ts (every page is in the list, and the import's screens have a walk of their own), src/app/(app)/(shell)/money/release-gate.test.ts;
    - docs/runbooks/accounts-setup.md (turning on "Google Picker API", if it's needed), docs/pre-production-checks.md, docs/architecture/architecture.md (change-log line).
  - **Acceptance criteria**:
    - The addresses and refusals in [contracts/import.md](contracts/import.md#addresses). Money settings has the row "Import from Google Sheets".
    - `/money/import/new` shows, for now, the spreadsheet's name and its tabs, and "Choose another spreadsheet".
    - The cookie is HTTP-only, only for `/money/import`, and gone after 50 minutes or on leaving.
    - Access that ended, a deleted file and Google being unavailable each say so, with a way to choose again or try again.
    - It works with and without the export's connection, and doesn't create, change or end one.
    - A preview passes Google's answer on through the fixed test address, file id included.
  - **Tests**:
    - Browser "015 AC-1.1 the adult chooses one spreadsheet on Google's page and Homi shows its tabs", with and without the export connected; the export's rows in the database are unchanged.
    - Browser "015 AC-7.3 ended access and a deleted file say so and offer to choose again".
    - Browser "015 AC-7.1 another member's access doesn't open the import's pages".
    - Browser: cancelled.
  - **How to test manually** (preview link, real Google, a made-up spreadsheet from the [quickstart](quickstart.md#setup)):
    1. Money → Settings → "Import from Google Sheets" → "Choose a spreadsheet". Google's page opens and offers only spreadsheets. If Google says an API is off, follow the pull request's steps to turn on "Google Picker API" (free) and try again.
    2. Cancel: you're back in Homi, which says nothing was chosen.
    3. Choose the spreadsheet: Homi shows its name and both tabs.
    4. Open "Export to Google Sheets": it's as it was before.
    5. In Google Sheets, File → Version history of the chosen sheet shows only your own changes.
    6. (No checkbox.) Added to pre-production checks: choosing a file from the installed app comes back into the app.

**Checkpoint — STOP**: real Google's chooser works with Homi. If it doesn't, stop and ask the product owner ([research R1](research.md#r1-choosing-the-spreadsheet-on-googles-own-page)).

---

## Phase 3: Foundational (tables, reading, saving)

**Purpose**: everything the steps on screen stand on. Nothing new to see.

**Independent test**: `npm run test:db && npm run test:unit && npm run test:integration -- import` pass.

- [x] T003 Add the three import tables and the import's mark on expenses and income, in supabase/migrations/0051_import.sql
  - **Blocked by**: T002 (merged, and the chooser confirmed)
  - **Covers**: AC-7.1 (database part)
  - **Files**:
    - supabase/migrations/0051_import.sql, supabase/tests/import.test.sql (new), src/lib/db/types.ts (regenerated with `npm run db:types`);
    - tests/integration/fixtures.ts (isolation.test.ts takes its tables from there), tests/e2e/fixtures.ts (the three tables and their clean-up);
    - docs/architecture/data-model.md, docs/runbooks/account-erasure.md (the line in [data-model.md](data-model.md#erasure)).
  - **Acceptance criteria**:
    - `finance.imports`, each field as data-model.md says: `imports.id`, `imports.google_file_id`, `imports.spreadsheet_name`, `imports.month`, `imports.expense_count`, `imports.income_count`.
    - `finance.import_layouts`: data-model.md `import_layouts.titles`, `import_layouts.kind`, `import_layouts.columns`.
    - `finance.import_matches`: data-model.md `import_matches.kind`, `import_matches.old_name`, `import_matches.skip`, `import_matches.category_id`, `import_matches.is_must`, `import_matches.member_id`, and the check that only the fitting columns are filled.
    - The changes to `expenses.source`, `expenses.source_id` and `income_entries.import_id` in [data-model.md](data-model.md#changed-tables). No existing row is rewritten, and the code now in production keeps working.
    - All three go through `platform.enable_household_table`.
  - **Tests**:
    - Database "015 AC-7.1 another house, a kid and a login without a house can't read or write imports".
    - Database: every field's limits; the unique rules; `import_id` only on a one-off income; the audit log and soft delete.
  - **How to test manually**: nothing to see.
    1. On the preview, add an expense and a one-off income: both work as before.

- [x] T004 [P] [US1] Read a tab and find its tables, in src/lib/sheet-import/find-tables.ts
  - **Blocked by**: T002 (merged, and the chooser confirmed)
  - **Covers**: AC-1.3 (rules part), AC-1.4 (suggestions part), AC-1.7
  - **Files**:
    - src/modules/google/client/sheet-reader.ts and sheet-reader.test.ts (`readTab`), index.ts, tests/fakes/google-server.ts (cells and merges), tests/boundaries/import-reads-only.test.ts (the "too big" error);
    - src/lib/sheet-import/find-tables.ts, suggest-columns.ts and their tests (new), read-cells.ts and text.ts (new, here and not in T005: telling titles from rows needs to read an amount), types.ts;
    - tests/fakes/old-sheets.ts (new: the three made-up sheets of [research R10](research.md#r10-testing)).
  - **Acceptance criteria**:
    - `readTab` asks Google only for what [research R3](research.md#r3-reading-the-sheet) lists, and refuses a tab over 3.5 MB instead of cutting it.
    - `findTables` follows [research R5](research.md#r5-finding-the-tables), and can be given corrected first and last columns and title row.
    - A merged cell's value counts for each row it covers.
    - `suggestColumns` suggests the kind and the columns in both languages, and only where the values fit.
  - **Tests**:
    - Unit "015 AC-1.3 three tables side by side are found, each ending at its own last row".
    - Unit "015 AC-1.4 columns are suggested from Hebrew and English titles".
    - Unit "015 AC-1.7 a merged area counts for every row beside it".
    - Unit: one simple table; unused drop-downs are empty rows; a table without titles; a cell with an error.
  - **How to test manually**: nothing to see; the tests are the check.

- [x] T005 [US1] [US3] Read the rows, find the unsure ones and build the preview, in src/lib/sheet-import/build-preview.ts
  - **Blocked by**: T004
  - **Covers**: AC-1.5 (rules part), AC-1.6, AC-1.8 (rules part), AC-2.1 (rules part), AC-2.4 (rules part), AC-3.2, AC-3.3, AC-3.4, AC-3.6 (rules part), AC-3.7 (rules part), AC-3.8 (rules part), AC-3.9 (rules part), AC-3.10 (rules part)
  - **Files**:
    - src/lib/sheet-import/read-rows.ts, old-names.ts, unsure.ts, build-preview.ts, index.ts and their tests (new; the rows' and decisions' tests are in build-preview.test.ts), and read-cells.test.ts for T004's read-cells.ts;
    - src/lib/months.ts and months.test.ts (the 120-month limit and the months that can be imported), src/modules/google/rules/export-range.ts, src/modules/google/index.ts and src/app/(app)/(shell)/money/export/page.tsx (use it);
    - specs/015-sheets-import/contracts/import.md (the functions as built).
  - **Acceptance criteria**:
    - The functions in [contracts/import.md](contracts/import.md#pure-functions-srclibsheet-import), by [research R3, R5](research.md#r3-reading-the-sheet), [R13 and R14](research.md#r13-one-month-chosen-by-the-adult).
    - Every row that isn't empty ends up in exactly one place: to import, to review, or left out with a reason (SC-003).
    - Every row to import has a day in the chosen month. No function works out the month from the sheet.
    - `applyDecision` refuses "import as it is" for an amount or day that isn't valid, and a correction that isn't valid.
    - The export's limit stays 120 months.
  - **Tests**:
    - Unit "015 AC-1.5 a day number is that day, and no date is the first", "015 AC-1.6 only the day of a full date is used, and another month is unsure" (03/04 in March, in April and in May).
    - Unit "015 AC-1.8 must or nice-to-have is suggested only when clear", "015 AC-2.1 old names are listed once with rows and money", "015 AC-2.4 rows with no category are one name".
    - Unit "015 AC-3.2 each left-out row has its reason", "015 AC-3.3 totals are left out, and a lone amount lower down is unsure", "015 AC-3.4 the ways to write an amount are one amount, to the agora".
    - Unit "015 AC-3.6 a long description is shortened and counted", "015 AC-3.7 each expense in Homi marks one row only", "015 AC-3.8 the sheet's total is compared with the rows".
    - Unit "015 AC-3.9 every kind of unsure row goes to its group", "015 AC-3.10 an unsure row without a decision is never to import".
    - Unit: every row of the three made-up sheets is counted once; 1,000 rows are read within a second.
  - **How to test manually**: nothing to see; the tests are the check.

- [x] T006 [US1] Save an import whole or not at all, in src/modules/finance/commands/importMoney.ts
  - **Blocked by**: T003, T005
  - **Covers**: AC-1.9 (server part), AC-1.11 (server part), AC-2.3 (server part), AC-2.5 (server part), AC-4.3 (server part), AC-7.2
  - **Files**:
    - src/modules/finance/commands/importMoney.ts, import-answers.ts (new), schemas.ts, schemas.test.ts, errors.ts, errors.test.ts, categories.ts (new categories by name), members.ts, index.ts, budget-alert-callers.test.ts;
    - messages/he.json, messages/en.json (the new refusals);
    - tests/integration/import-save.test.ts (new), tests/integration/finance-access.test.ts.
  - **Acceptance criteria**:
    - `ImportInput` and the refusals in [contracts/import.md](contracts/import.md#module-finance), and every rule in [data-model.md](data-model.md#rules-when-saving).
    - It follows [research R6](research.md#r6-saving): one transaction, groups of 500, the page's id, new categories in the same transaction. Sent twice, it adds nothing and returns the first result.
    - It saves the import (data-model.md `imports.month`, `imports.expense_count`, `imports.income_count`), and the answers (data-model.md `import_layouts.columns`, `import_matches.old_name`), the latest winning.
    - No notification, no budget alert, no recurring bill or income.
  - **Tests**:
    - Integration "015 AC-1.9 every row is saved with its exact amount, day, category and description, or none is" (a failure in the last group).
    - Integration "015 AC-1.11 all its expenses have the chosen payer", "015 AC-2.3 the 24-category limit holds", "015 AC-2.5 a failed import creates no category", "015 AC-4.3 a ticked line is a one-off income on the first".
    - Integration "015 AC-7.2 only the money, the import and the answers are kept".
    - Integration: sent twice, also at the same moment; two adults at once; a category deleted meanwhile is named; the current month, a month over 10 years back, 1,001 rows and day 31 in a 30-day month are refused; 1,000 rows within 20 seconds; the month's totals and each category's match (SC-002).
  - **How to test manually**: nothing to see; the tests are the check.

- [x] T007 [P] [US3] [US6] Add finance's answers for the import: remembered matches and likely repeats, in src/modules/finance/queries/findImportRepeats.ts
  - **Blocked by**: T006
  - **Covers**: AC-3.7 (server part), AC-6.2 (server part)
  - **Files**: src/modules/finance/queries/findImportRepeats.ts, getImportAnswers.ts (new), schemas.ts, index.ts; tests/integration/import-answers.test.ts (new), tests/integration/finance-access.test.ts
  - **Acceptance criteria**:
    - `findImportRepeats` follows [research R7](research.md#r7-likely-repeats), for one month, and says when that month was last imported, undone imports left out.
    - `getImportAnswers` follows [research R9](research.md#r9-remembered-answers): a match to a deleted category or a member who left isn't offered.
  - **Tests**:
    - Integration "015 AC-3.7 paid expenses and bill payments count as repeats, estimates don't", and income by member.
    - Integration "015 AC-6.2 a match is remembered for the house, unless its category or member is gone".
    - Integration: another house's money and answers never appear.
  - **How to test manually**: nothing to see; the tests are the check.

**Checkpoint**: a month can be read, checked and saved, without screens.

---

## Phase 4: User Stories 1, 2 and 4 - From the sheet to matched rows (Priority: P1, P2)

**Goal**: the adult chooses the month and tab, and says what everything is.

**Independent test**: quickstart scenario 1, steps 2–5.

- [x] T008 [US1] Add the steps "Month and tab" and "Tables", in (shell)/money/import/new/ImportSteps.tsx
  - **Blocked by**: T005, T007
  - **Covers**: AC-1.2, AC-1.3, AC-1.4, AC-1.5, AC-3.5
  - **Files**:
    - (shell)/money/import/new/ImportSteps.tsx, MonthAndTab.tsx, TablesStep.tsx, StepNav.tsx, import-answers.ts and import-answers.test.ts (new: the page's answers, step by step), page.tsx; actions.ts (`readTab`, `findRepeats`), import-server.ts;
    - messages/he.json, messages/en.json; src/ui/components/SegmentedControl.tsx (it can start with nothing chosen, for T009 and T010), its gallery entry and docs/architecture/ui-components.md;
    - src/lib/format.ts (a month's name alone); src/modules/finance/default-names.ts (the default categories' names in both languages, for T009);
    - tests/e2e/import-steps.spec.ts, tests/e2e/import-world.ts (new: what the import's browser tests share), tests/fakes/google-server.ts (a test's own made-up tabs), tests/e2e/import.spec.ts, docs/architecture/architecture.md (change-log line).
  - **Acceptance criteria**:
    - Steps 1 and 2 of [contracts/import.md](contracts/import.md#the-steps-on-moneyimportnew). The month is empty until the adult chooses it, and nothing suggests one.
    - The chosen month is written on every step.
    - Changing the month or tab asks first when later answers would be lost. (Until the review, T010, no answer depends on the month.)
    - Leaving asks first, then saves nothing and ends the access. Reloading warns. A link to another screen also asks, and the access then ends by itself within the hour.
    - On a phone a table is one card per column.
  - **Tests**:
    - Browser "015 AC-1.2 the adult chooses one tab, and a single tab is already chosen".
    - Browser "015 AC-1.3 each table is shown and can be corrected", "015 AC-1.4 the amount and category are needed, the rest is optional".
    - Browser "015 AC-1.5 the month starts empty, and only months that are over can be chosen" (also with a tab named "January 2026").
    - Browser "015 AC-3.5 going back keeps the answers, and leaving asks first".
    - Accessibility checks, he and en, 320 px and a computer.
  - **How to test manually** (preview link):
    1. Quickstart scenario 1, steps 2 and 3.
    2. Correct a table's first column, go on, and come back: the correction is still there.
    3. Repeat in Hebrew at 320 px wide.

- [x] T009 [US2] [US4] Add the step "Categories", with must or nice-to-have, income and the payer, in (shell)/money/import/new/MatchStep.tsx
  - **Blocked by**: T008
  - **Covers**: AC-1.8, AC-1.11, AC-2.1, AC-2.2, AC-2.3, AC-2.4, AC-4.1, AC-4.2
  - **Files**: (shell)/money/import/new/MatchStep.tsx, CategoryMatch.tsx, IncomeMatch.tsx, match-parts.ts, import-matches.ts (what each old name is) and its test, import-house.ts (what the page knows about the house) (new), ImportSteps.tsx, page.tsx, import-answers.ts and its test; messages/he.json, messages/en.json; tests/e2e/import-steps.spec.ts, import-world.ts
  - **Acceptance criteria**:
    - Step 3 of [contracts/import.md](contracts/import.md#the-steps-on-moneyimportnew). Only an equal name is matched already; nothing else is guessed.
    - Every name needs an answer before going on, and the screen says how many are left.
    - Hidden categories are marked. At 24 categories, "New category" says why it can't be used.
    - No income line is ticked until the adult ticks it.
  - **Tests**:
    - Browser "015 AC-1.8 each must or nice-to-have value is set once", "015 AC-1.11 one payer, me by default".
    - Browser "015 AC-2.1 each old name shows its rows and money", "015 AC-2.2 an equal name is matched, others aren't guessed", "015 AC-2.3 a name goes to a category, a new one or nowhere", "015 AC-2.4 No category is matched like a name".
    - Browser "015 AC-4.1 no income line is ticked at first", "015 AC-4.2 a ticked line has a member, me by default".
  - **How to test manually** (preview link):
    1. Quickstart scenario 1, steps 4 and 5.
    2. Repeat in Hebrew at phone size.

**Checkpoint**: everything is matched; nothing can be imported yet.

---

## Phase 5: User Story 3 - Review, preview and import (Priority: P1)

**Goal**: the adult decides about unsure rows, sees what will happen, and imports.

**Independent test**: quickstart scenarios 1 and 3.

- [x] T010 [US3] Add the step "Review" for unsure rows, in (shell)/money/import/new/ReviewStep.tsx
  - **Blocked by**: T009
  - **Covers**: AC-3.7, AC-3.9, AC-3.10
  - **Files**: (shell)/money/import/new/ReviewStep.tsx, RowEditor.tsx, RowSays.tsx, import-review.ts (the decisions) and its test, PreviewStep.tsx (empty until T011) (new), ImportSteps.tsx, MonthAndTab.tsx (another month asks first once rows are decided), import-answers.ts and its test; messages/he.json, messages/en.json; tests/e2e/import-review.spec.ts (new)
  - **Acceptance criteria**:
    - Step 4 of [contracts/import.md](contracts/import.md#the-steps-on-moneyimportnew), by [research R14](research.md#r14-the-review). No row has a decision at first.
    - Each row shows what the sheet says, its row number and why it's unsure.
    - "Import as it is" isn't offered, for a row or a group, when the amount or day isn't valid.
    - The screen says how many rows still need a decision, and doesn't go on before that.
    - Corrections change nothing in the sheet, and the screen says so.
  - **Tests**:
    - Browser "015 AC-3.7 a likely repeat comes up as Already in Homi?".
    - Browser "015 AC-3.9 unsure rows are grouped by reason, and with none the step is skipped".
    - Browser "015 AC-3.10 a row is imported, corrected or left out, one by one or as a group, and none is skipped".
  - **How to test manually** (preview link):
    1. Add an expense in Homi for January 2026 equal to one in the sheet. In the sheet's January tab, change one amount to `$30` and one day to `32`.
    2. Import January up to the review: the three rows are there, with their reasons. You can't continue yet.
    3. Correct one, leave one out, import one as it is: now you can continue.
    4. Repeat in Hebrew at phone size.

- [x] T011 [US1] [US3] Add the preview and Import, in (shell)/money/import/new/PreviewStep.tsx
  - **Blocked by**: T010
  - **Covers**: AC-1.9, AC-1.10, AC-2.5, AC-3.1, AC-3.6, AC-3.8, AC-3.11, AC-4.3
  - **Files**:
    - (shell)/money/import/new/PreviewStep.tsx, Done.tsx, NoAnswer.tsx (a lost connection, or ended access), use-save-import.ts, import-to-save.ts (what's sent) and its test (new), ImportSteps.tsx, RowEditor.tsx, MatchStep.tsx, StepNav.tsx, page.tsx (the 60-second limit); actions.ts (`importRows`);
    - src/ui/components/MoneyRow.tsx (a row can be a button), its gallery entry and docs/architecture/ui-components.md;
    - src/modules/finance/queries/getExpense.ts, queries/income.ts and the expense and income pages ("Came from an import");
    - messages/he.json, messages/en.json; tests/e2e/import-save.spec.ts (new); docs/product/finance.md, docs/architecture/architecture.md (change-log lines).
  - **Acceptance criteria**:
    - Step 5 and "Done" of [contracts/import.md](contracts/import.md#the-steps-on-moneyimportnew), except "Import another month" (T012). The Import button says how many expenses and incomes, and the month.
    - What's sent is what the preview showed. The file id comes from the cookie, not from the page.
    - A second tap while saving does nothing. With a lost connection, trying again can't import twice.
    - After any refusal nothing is saved and the answers stay. A category that's gone has to be matched again.
    - Another row's editor is T010's.
  - **Tests**:
    - Browser "015 AC-1.9 Import saves every included row, and a failure saves none", "015 AC-1.10 an imported expense is an ordinary one that says where it came from".
    - Browser "015 AC-2.5 leaving at the preview creates no category", "015 AC-3.1 the preview shows the month and every row, and nothing is saved", "015 AC-3.6 the preview says how many descriptions were shortened".
    - Browser "015 AC-3.8 a different total is pointed out and doesn't stop the import", "015 AC-3.11 any row can be corrected or left out", "015 AC-4.3 the salary is in that month's income".
    - Browser: the sheet changes after the preview; the preview of 500 rows shows within 5 seconds locally (SC-005).
  - **How to test manually** (preview link):
    1. Quickstart scenario 1, all steps.
    2. Quickstart scenario 3, steps 2–5, in a month that wasn't imported yet, on a copy of the January tab.
    3. Open the year: January 2026 shows the same numbers.

**Checkpoint**: one month can be imported.

---

## Phase 6: User Story 6 - The next month is quicker (Priority: P2)

**Goal**: a year is 12 quick imports.

**Independent test**: quickstart scenario 2.

- [x] T012 [US6] Fill in remembered answers and add "Import another month", in (shell)/money/import/new/ImportSteps.tsx
  - **Blocked by**: T011
  - **Covers**: AC-6.1, AC-6.2, AC-6.3
  - **Files**: (shell)/money/import/new/ImportSteps.tsx, MonthAndTab.tsx, TablesStep.tsx, MatchStep.tsx, CategoryMatch.tsx, IncomeMatch.tsx, Done.tsx, import-answers.ts, import-matches.ts, import-remembered.test.ts (new); actions.ts (`loadAnswers`); messages/he.json, messages/en.json; tests/e2e/import-again.spec.ts (new); docs/architecture/architecture.md (change-log line)
  - **Acceptance criteria**:
    - Filled-in answers are marked as remembered and can be changed. A step with nothing left to answer can be passed with one tap.
    - The month and the review's decisions are never remembered or filled in.
    - "Import another month" goes to step 1 with the same spreadsheet while the access lasts; after that it offers to choose the file again. The month imported before is marked.
  - **Tests**:
    - Browser "015 AC-6.1 a table with the same titles is filled in and can be changed".
    - Browser "015 AC-6.2 only a new name needs an answer", and after a matched category was deleted.
    - Browser "015 AC-6.3 another month is imported from the same spreadsheet without choosing it again", and after the access ended.
  - **How to test manually** (preview link):
    1. Quickstart scenario 2: under 2 minutes.
    2. Tap "Import another month" again: no month is chosen, and choosing January says when it was imported.

---

## Phase 7: User Story 5 - Undo an import (Priority: P2)

**Goal**: a wrong import is gone in one step.

**Independent test**: quickstart scenario 4.

- [x] T013 [US5] Undo an import on the server, in src/modules/finance/commands/undoImport.ts
  - **Blocked by**: T011
  - **Covers**: AC-5.2 (server part), AC-5.3 (server part), AC-5.4
  - **Files**:
    - src/modules/finance/commands/undoImport.ts, queries/listImports.ts (new), queries/listDeleted.ts, commands/restoreExpense.ts, commands/incomeEntries.ts, errors.ts, index.ts;
    - budget-alert-callers.test.ts; docs/architecture/architecture.md (change-log line);
    - tests/integration/import-undo.test.ts (new), tests/integration/finance-access.test.ts.
  - **Acceptance criteria**:
    - [Research R8](research.md#r8-undo): one transaction, soft delete, a second undo does nothing.
    - Rows deleted earlier by hand stay deleted, and aren't listed in "Recently deleted" once the import is undone.
    - `listImports` returns what AC-5.1 needs, and how many rows changed since.
  - **Tests**:
    - Integration "015 AC-5.2 undo removes what's left of the import, and every total is as before" (every month's totals and the year, SC-004).
    - Integration "015 AC-5.3 changed, tagged and refunded rows are counted and removed", "015 AC-5.4 an undone import's rows aren't in Recently deleted, and its categories stay".
    - Integration: another house; two undos at once; a month imported twice, one undone; an undone expense can't be restored by its address.
  - **How to test manually**: nothing to see until T014.

- [ ] T014 [US5] List the imports with Undo, in (shell)/money/import/page.tsx
  - **Blocked by**: T012, T013
  - **Covers**: AC-5.1, AC-5.2, AC-5.3
  - **Files**: (shell)/money/import/page.tsx, ImportList.tsx (new), actions.ts (`undoImport`); messages/he.json, messages/en.json; tests/e2e/import-undo.spec.ts (new)
  - **Acceptance criteria**:
    - Newest first, with the spreadsheet's name, month, who, when and the two counts. An undone one stays, marked, without Undo.
    - Undo asks first, with the numbers, and how many were changed since.
    - With no imports there's an empty state. The list and Undo also work without the Google settings.
  - **Tests**:
    - Browser "015 AC-5.1 any adult sees every import of the house", "015 AC-5.2 undo asks first and the month is as before", "015 AC-5.3 undo says how many were changed".
  - **How to test manually** (preview link, House A's two adults):
    1. Quickstart scenario 4, all steps, as the adult who didn't import.

---

## Phase 8: User Story 7 - Privacy and access, and release (Priority: P1)

**Independent test**: quickstart scenario 5.

- [ ] T015 [US7] Prove the sheet is never changed, sweep access and the switch, and update the privacy page and documents, in tests/integration/import-access.test.ts
  - **Blocked by**: T014
  - **Covers**: AC-7.1, AC-7.3, AC-7.4, AC-7.5
  - **Files**:
    - tests/integration/import-access.test.ts, tests/integration/import-never-writes.test.ts, tests/e2e/production/import.spec.ts (new);
    - src/app/(public)/privacy/page.tsx, messages/he.json, messages/en.json, tests/e2e/public-pages.spec.ts;
    - docs/product/finance.md, privacy.md, 00-overview.md; docs/architecture/architecture.md, data-model.md (where what was built differs from the plan); docs/runbooks/release-switches.md.
  - **Acceptance criteria**:
    - **Never writes:** with the chosen sheet in the fake Google and the same account connected for the export, the test imports, corrects a row, fails, undoes, exports, refreshes at night, disconnects and deletes the money. The chosen file got only GET requests, and is exactly the same (SC-006).
    - Every page, address and action is tried as an outsider, another house's member, a removed member and a login without a house.
    - The token, Google's code and the sheet's cells appear in no page address, log, audit entry or error.
    - The privacy page says what AC-7.4 asks, and that Homi only reads a chosen spreadsheet. The product owner approves the wording in the pull request.
    - With `import` off in production mode there's no trace of it, and imported expenses still work.
  - **Tests**:
    - Integration "015 AC-7.5 a chosen spreadsheet gets only reads and stays the same, whatever happens in Homi".
    - Integration "015 AC-7.1 nobody but the house's adults can use any part of the import", "015 AC-7.3 removed access saves nothing and leaves imported money alone".
    - Browser "015 AC-7.4 the privacy page says Homi can read a spreadsheet you choose".
    - Production browser: with `import` off, the pages aren't found and Money settings has no row.
  - **How to test manually** (preview link):
    1. Quickstart scenario 5.
    2. Read the new privacy text in both languages.
    3. In Google Sheets, File → Version history of the test sheet shows only your own changes.

- [ ] T016 Release the import: run the quickstart and write specs/015-sheets-import/release-notes.md
  - **Blocked by**: T015
  - **Covers**: none. This task checks SC-001–SC-006 with real Google.
  - **Files**: specs/015-sheets-import/release-notes.md (new), quickstart.md, tasks.md
  - **Acceptance criteria**:
    - `npm run check:ac` reports all 42 criteria covered.
    - The notes say what's new, which switch to turn on (`import`), what to check in Google Cloud for production, and how to undo. They suggest importing one month first, and comparing it with the sheet, before the other eleven.
  - **Tests**: none new; the full suite passes.
  - **How to test manually**:
    1. Run the whole [quickstart](quickstart.md) on the preview link, in Hebrew and English, at phone size and laptop width.
    2. Read the release notes.
    3. After merging (no checkbox): turn on `import` in production, import one real month and compare its totals with the sheet.

---

## Dependencies and execution order

| Task | Blocked by |
| --- | --- |
| T001 switch, read-only client, short access | — |
| T002 choose a file (US1) | T001 |
| **Owner: the chooser works with real Google** | T002 |
| T003 tables | T002 |
| T004 read a tab, find tables (US1) | T002 |
| T005 rows, unsure rows, preview rules (US1, US3) | T004 |
| T006 save an import (US1) | T003, T005 |
| T007 remembered matches, repeats (US3, US6) | T006 |
| T008 month, tab and tables on screen (US1) | T005, T007 |
| T009 categories, income, payer on screen (US2, US4) | T008 |
| T010 the review (US3) | T009 |
| T011 preview and Import (US1, US3) | T010 |
| T012 another month, remembered answers (US6) | T011 |
| T013 undo on the server (US5) | T011 |
| T014 the list and Undo (US5) | T012, T013 |
| T015 never writes, access, privacy (US7) | T014 |
| T016 release | T015 |

## Parallel opportunities

- T003 beside T004 and T005: the database and the pure rules share no file.
- T012 beside T013: the screen and the server.

## Implementation strategy

- **First:** T001 and T002, because real Google's answer decides whether the rest stands.
- **MVP:** T001–T011: one month, checked and saved (US1–US4).
- **Then** the other eleven months (T012), undo (T013, T014), the sweep and the release. Undo comes before the release, so no real month is imported without it.
- Nothing shows in production until `import` is on, so every merge is safe.
- **Batches:** T001–T002, then T003–T007 (almost nothing to check by hand), T008–T011, T012–T015; T016 goes alone.
