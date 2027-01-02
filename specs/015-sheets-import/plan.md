# Implementation Plan: Import past months from Google Sheets

**Branch**: `015-sheets-import/spec` (planning); then each task or batch into `main` | **Date**: 2027-01-02 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/015-sheets-import/spec.md`, approved by the product owner on 2027-01-02 and revised the same day at their request. This plan was approved on 2027-01-02, with its flagged points.

## Summary

An adult chooses an old spreadsheet, the month and its tab, says what the tables are, matches the old names, decides about the rows Homi isn't sure of, checks a preview, and imports the month all at once. A year is 12 imports. An import can be undone.

**How:**

- **The sheet is only ever read** (R12). The import gets a Google client that has no way to write.
- **One month per import, chosen by the adult** (R13), never worked out from the sheet.
- **Unsure rows wait for a decision** before the preview (R14).
- **Choosing happens on Google's own page** (R1). No Google code runs in Homi, and the browser security policy stays as it is.
- **Access lasts under an hour and isn't saved on the server** (R2).
- **The matching happens in the page** (R4). The old sheet is never stored, not even as a draft.
- **One finance command saves everything or nothing** (R6), and sending twice adds nothing.
- **Three small tables**: imports, and the two kinds of remembered answers ([data-model.md](data-model.md)).
- **Behind a new `import` release switch.**

Reasons and alternatives: [research.md](research.md). Pages and functions: [contracts/import.md](contracts/import.md). Manual tour: [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node 24, SQL (Postgres 17 on Supabase)

**Primary Dependencies**: unchanged. **No new package.**

**Storage**: schema `finance`: 3 new tables, 2 changed ones; 1 release switch; migration 0050. No files.

**External service**: none new. The Google Sheets API is already used; this adds Google's file chooser with the same permission and the same client.

**Testing**: Vitest (the pure rules; integration with the fake Google), pgTAP (the new tables), Playwright (phone and desktop, he and en), a production-mode release gate. Test names start with `015 AC-x.y`.

**Target Platform**: phones and computers, from 320 px wide.

**Project Type**: web application (single Next.js app, modular monolith)

**Performance Goals**: preview of 500 rows within 5 seconds (SC-005); an import of 1,000 rows within 20 seconds.

**Constraints**: free tiers; **0 scheduled calls a day** (R11); no personal data in the repository; `main` releasable after every merge.

**Scale/Scope**: about 12 imports per imported year. 2 new pages, 6 actions, 1 more kind of Google visit, 5 finance functions.

## Constitution Check

*GATE: passed before research, and checked again after the design.* (Constitution 3.1.0.)

| Principle | How this plan complies | Status |
| --- | --- | --- |
| I. Product documents | Traces to 00-overview.md (data portability) and finance.md. The building tasks update finance.md, privacy.md and 00-overview.md. Refinements of the spec are flagged below. | Pass |
| II. Module boundaries | `google` reads the sheet, `finance` saves the money, and the page's actions join them. Neither calls the other for this. Pure rules are in `src/lib`, as in spec 014. | Pass |
| III. Data safety | Household tables with RLS, audit and soft delete. Undo is a soft delete. Integer agorot. Months in the house's time zone. One transaction. | Pass |
| IV. Tests | All 42 criteria get tests and a quickstart step. Real Google is the owner's check on a preview. | Pass |
| V. Simplicity, zero cost | No package, service or job. | Pass |
| VI. Mobile-first, Hebrew-first | `@/ui` only (`Steps`, `Select`, `Checkbox`, `MoneyRow`, `Dialog`...). Columns are cards on a phone. A missing variant goes into the library and gallery. | Pass |
| VII. Reviewable | Eight build steps, each a small pull request or part of a batch. | Pass |
| VIII. Public, production-ready | The switch hides it. The short access is encrypted and never logged. Test sheets are made up. | Pass |

## Flagged for the owner

Points 1–7 are from the first version; 8–11 come with the revision.

1. **The import doesn't need the export's connection, and doesn't make one** (R2). You choose a file, and after about an hour at most the access is over. This refines AC-1.1 and AC-7.3, which said "connect first".
2. **One thing only real Google can confirm** (R1): that its chooser works with Homi's existing Google setup. It's the first thing built, so you can check it before the rest depends on it. If it fails, I stop and ask: the fallback needs Google's code allowed inside Homi.
3. **Reloading the page in the middle starts the matching again** (R4). That's the price of never storing your sheet. The page warns before leaving.
4. **Amounts use the cell's real value, not the rounded one shown** (R3). ₪319 on screen that is really ₪319.33 comes in as ₪319.33.
5. **A new category made during an import gets a 🏷️ and the first free colour** (R6). You can change both later.
6. **The repeat check counts paid expenses, not estimates** (R7).
7. **An undone import stays in the list, marked as undone.**
8. **Google's permission screen will mention editing** (R12). Google has no read-only version of the "only files you choose" permission. Homi's own code and tests make sure it only reads.
9. **The review comes before saving, and blocks it** (R14). Nothing unsure is imported until you decide, one by one or a whole group at once.
10. **One month is one tab** (R13). If a month is spread over two tabs, it's two imports into the same month.
11. **"Import another month"** keeps the same file open for the next month, so a year in one file needs one visit to Google, or another after about an hour (R2).

## Project Structure

### Documentation (this feature)

```text
specs/015-sheets-import/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md
├── contracts/import.md
├── checklists/requirements.md
└── tasks.md                     # /speckit-tasks
```

### Source Code (repository root)

```text
supabase/migrations/0050_import.sql, supabase/tests/import.test.sql

src/
├── lib/sheet-import/                        # new: the pure rules, with tests
├── lib/months.ts                            # the 120-month limit, shared with the export
├── lib/release-switches.ts                  # FEATURES += "import"
├── modules/google/client/ (+ sheet-reader.ts), rules/state.ts, rules/visit.ts
├── modules/finance/commands/importMoney.ts, undoImport.ts
├── modules/finance/queries/listImports.ts, getImportAnswers.ts, findImportRepeats.ts
├── modules/finance/queries/listDeleted.ts, getExpense.ts, commands/restoreExpense.ts, incomeEntries.ts
├── app/google/round-trip.ts, connect/route.ts, callback/route.ts
└── app/(app)/(shell)/money/import/          # the list, new/ (the steps), actions.ts

messages/he.json, en.json                    # import.*, and the privacy page
tests/fakes/google-server.ts, old-sheets.ts; tests/integration/import-*.test.ts; tests/e2e/import*.spec.ts
docs/                                        # product, architecture, decisions, two runbooks
```

**Structure Decision**: unchanged. No new module.

## Build order (input for `/speckit-tasks`)

1. **Choosing a file:** the `import` switch, the third kind of visit, the cookie, the read-only client and its guards (R12), the tab list, the fake's chooser. A plain page shows the spreadsheet's name and tabs. **You check it with real Google on the preview.**
2. **Tables in the database:** the rest of migration 0050, pgTAP, isolation tests. (If step 1 merges first, its switch is migration 0050 and this is 0051.)
3. **Reading the sheet:** cells and merges from Google; `findTables`, days, amounts, suggestions, totals, and which rows are unsure.
4. **Saving:** `importMoney`, answers, repeats, with integration tests, 1,000 rows included.
5. **The steps on screen:** month and tab, tables and columns.
6. **Categories, income, payer, review, preview, Import, "Import another month".** Likely two tasks: the review is one of its own.
7. **The list, undo, "came from an import", Deleted.**
8. **Privacy page, access sweep, release gate, documents;** then the release task on its own.

Step 2 doesn't need step 1, and the rules in step 3 need neither. But nothing after step 1 is worth merging until you've confirmed the chooser.

**Decisions to record while building** (`decisions.md`): Google's redirect chooser; short access in an encrypted cookie, with nothing saved; matching in the browser, without drafts; a read-only client for chosen sheets.

## Owner actions

| When | What |
| --- | --- |
| Done | This plan is approved, with the flagged points |
| Step 1 | On the preview, choose a made-up spreadsheet with your Google account. If Google says an API is off, turn on "Google Picker API" in Google Cloud (free); the pull request will have the steps |
| Each pull request | Run "How to test", then merge |
| Release | Run the quickstart, then turn on `import` in production |

No new secret or Vercel setting is expected.

## Risks

| Risk | Mitigation |
| --- | --- |
| Google's chooser doesn't work with Homi's client | Built and checked first (step 1); the fallback is known |
| Homi changes an old sheet | The import's client can only read; tests check every request to Google and that the sheet is the same afterwards (R12) |
| Wrong money enters a house | Review of unsure rows, preview with reasons, the sheet's own totals beside Homi's, whole undo |
| The wrong month is chosen | The month is written on every step and on the Import button; whole undo |
| Homi misreads a table's shape | The adult can correct columns and the title row; the answers are remembered |
| The short access leaks | Encrypted, tied to the member, unreadable to scripts, limited to one address and under an hour |
| A large import times out | One month only, saved in groups and measured at 1,000 rows; a failure saves nothing |
| Spec 012's clean-up adds a migration at the same time | Whichever merges second takes the next number |

## Complexity Tracking

No deviations from the constitution.
