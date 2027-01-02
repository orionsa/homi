# Research: Import past months from Google Sheets

Decisions for [plan.md](plan.md), each with its reason and what else was considered. Google's rules were read on 2027-01-02 in Google's own documentation (sources at the end).

## R1. Choosing the spreadsheet on Google's own page

- **Decision:** the redirect version of Google's file chooser. Homi sends the adult to the same Google address the export uses, with a few more parameters. Google shows its chooser and returns to `/google/callback` with a one-time code and the chosen file's id.
  - Parameters: `scope` = `drive.file` alone, `prompt=consent`, `trigger_onepick=true`, `mimetypes=application/vnd.google-apps.spreadsheet`, plus our usual signed `state` and PKCE. No `allow_multiple`: one file (AC-1.1).
  - Google allows no other permission beside `drive.file` here, so Homi doesn't learn the account's address, and doesn't need it.
  - It's a third kind of visit, `import`, next to `drive` and `calendar`. Previews pass the answer on exactly as today (spec 011, R3); the whole query travels, so the file's id does too.
- **Why:** nothing from Google runs inside Homi. No script, no frame, no API key, and the browser security policy doesn't change.
- **Cost and review:** `drive.file` is non-sensitive and already used. The Sheets API has no charge. The chooser's pages mention no price or quota.
- **Not confirmed by the documentation, so checked first** (plan, step 1, on a preview with real Google):
  1. that the chooser accepts Homi's kind of Google client ("web application"). The page says it puts no extra limits on the return address, but its examples are for desktop apps;
  2. that `state` comes back. General OAuth pages say so; the chooser's page doesn't list it;
  3. whether "Google Picker API" has to be turned on in the Google Cloud project.
- **If 1 or 2 fails:** stop and ask the product owner. The fallback is the chooser that runs inside the page. It needs Google's scripts and frame allowed in the security policy, and a public API key.
- **Alternatives:** that in-page chooser first (weakens the policy for every page); pasting a link (`drive.file` can't open a file that wasn't chosen); reading all spreadsheets (a sensitive permission, with Google's review); uploading a file (the product docs say Google Sheets; no benefit over choosing).

## R2. Access for an hour, never stored on the server

- **Decision:** ask with `access_type=online`, which gives an access token and no lasting one. The callback encrypts the token, the file id, the member id and the expiry, and puts them in a cookie:
  - AES-256-GCM with the existing key and code (spec 011, R4), under its own label, so the value can't stand in for a stored token;
  - HTTP-only, `Secure`, `SameSite=Lax`, only for `/money/import`, and gone after 50 minutes, or when the adult finishes or leaves. It stays after an import, so "Import another month" (AC-6.3) needs no new visit to Google.
- **Each read checks** that the cookie's member is the one signed in, still an active adult, and that it hasn't expired.
- **Why:** importing is one sitting. With nothing saved there's nothing to leak, disconnect, erase or clean up. This is the refinement of AC-1.1 and AC-7.3.
- **Size:** a browser keeps about 4 KB per cookie. If the encrypted value is larger than 3,800 characters, the visit fails safely, with a log line that holds no value.
- **What stays at Google:** Google remembers that the file was opened with Homi until the person removes Homi in their Google account. If the same Google account is also connected for the export, that connection could technically open the chosen file. Homi never uses it for that; the privacy page says what Homi can use (AC-7.4).
- **Alternatives:** reusing the export's connection (the import would need it, and mixes two purposes); a database table for short-lived access (audit, erasure and clean-up for a value that lives an hour).

## R3. Reading the sheet

- **Decision:** two calls, with a field mask, so only what's needed comes back:
  1. the spreadsheet's title and its tabs (id, title, hidden, type), to choose from. Only ordinary grid tabs are offered; hidden ones are marked;
  2. for the chosen tab: merged ranges, and for each cell its value, its shown text and its number format's type.
- **What Homi keeps of a cell:** the shown text, the number if it is one, and one of `text`, `number`, `date`, `error`. Google stores dates as days since 30 December 1899.
- **No silent cut:** Homi asks for the whole tab. If the compact result is over 3.5 MB it refuses and says the tab is too big (Vercel's answers are limited to 4.5 MB), so every row is accounted for (SC-003).
- **Merged ranges:** the one value found in the range counts for each of its rows (AC-1.7).
- **Amounts** use the cell's number, rounded to the nearest agora. A cell showing ₪319 that holds 319.33 is imported as ₪319.33. Text amounts go through `parseShekels`, after removing ₪, ש״ח and NIS. A dollar or euro sign, or another currency's code, in the shown text means "another currency", which goes to the review.
- **Limits:** 60 reads a minute per person. Errors use the export's existing sorting and retries.
- **Alternatives:** `values.get` (no merged ranges, no dates apart from numbers); exporting the file as CSV (one tab, no merges).

## R4. The steps run in the browser; nothing half-done is stored

- **Decision:** the server reads the tabs and hands the cells to the page. Finding tables, matching, reading rows and building the preview are pure functions in `src/lib/sheet-import/`, used by the page. Import sends the finished rows to one server action.
  - They're in `src/lib` for the reason of spec 014: the browser can't load a module's `index.ts`.
- **Why it's safe:** the adult may type any of these expenses by hand, so sending rows gives no new power. The server still checks every row: amount, date range, category, member, limits. House isolation is the database's, as always.
- **What it gives:** going back costs nothing (AC-3.5), leaving leaves nothing behind (AC-7.2), and what was previewed is exactly what's sent, even if the spreadsheet changed.
- **The cost:** reloading the page starts again from choosing the month and tab while the access lasts. The page warns before leaving.
- **Alternatives:** a saved draft (the whole private sheet would sit in the database, its audit log and the backups); reading and matching again on the server at Import (the sheet may have changed since the preview).

## R5. Finding the tables

- **Decision:** simple rules the adult can correct (AC-1.3):
  1. the title row is the first row with at least two filled cells;
  2. a column that is empty all the way, title included, separates two tables;
  3. a table ends at its own last row with content;
  4. suggested kind: income when a label column and an amount column are all there is; otherwise expenses. Correcting means choosing the first column, last column and title row.
- **Suggested columns** come from a short list of titles in both languages (תאריך, קטגוריה, תחום, סעיף, פירוט, סכום, נחיצות, הגדרה; date, category, amount, details...), and only when the column's values fit.
- **Empty rows:** a row with no amount, date or description counts as empty, even if it holds a drop-down or a merged area.
- **Totals** (AC-3.3): a cell beginning with סה״כ, סך הכל or "Total", with any kind of quote mark, or an amount and nothing else in the table's first row. Lower down, an amount with nothing else goes to the review. The first total in an expenses table is the sheet's own total for AC-3.8. A difference that rounding to agorot explains isn't pointed out.

## R6. Saving

- **Decision:** one finance command, `importMoney`, in one transaction (AC-1.9), called with an id made by the page.
  - **Sent twice:** the id is the import's own key, so a second send returns the first result and adds nothing.
  - **Rows are added in groups of 500**, each expense with its month row. The existing one-at-a-time writer would make about four queries per row. The commit-time check still verifies every expense.
  - **No alerts, no notifications** (FR-007): budget alerts are only for the current month, which an import can't touch.
  - **New categories** are made in the same transaction (AC-2.5), with a 🏷️ and the first free colour; both can be changed later.
- **Up to 1,000 rows** in one import; a month has about 100. The task measures it against the 60-second limit this page sets; the request stays under the app's existing 4 MB.
- **Ten years back:** the limit moves from the google module to `src/lib/months.ts`, because finance can't use google (google uses finance). Both then read the same number.
- **Alternatives:** many calls of `createExpense` (about four queries a row); saving in parts (can't be all or nothing).

## R7. Likely repeats

- **Decision:** `findImportRepeats` returns, for the chosen month, the live expenses' category and amount with a count, and the same for income with its member. The page sends at most that many matching rows to the review (AC-3.7).
  - An expense counts in the month it was paid, with the amount paid, before refunds.
  - Only real expenses count, not estimates.
  - Rows going to a new category can't be repeats.
- It's asked before the review opens. An expense added by someone in the minutes between is not caught; the undo is there for it.

## R8. Undo

- **Decision:** undoing soft-deletes the import, and its expenses and income that are still there, in one transaction. Month rows and refunds aren't touched, exactly as when one expense is deleted.
  - `listDeleted` leaves out whatever belongs to an undone import (AC-5.4), and restoring one of them is refused.
  - "Changed since" (AC-5.3) counts rows changed after the import, tagged or refunded.
  - It asks with the count, in the app's usual dialog. A second undo does nothing.

## R9. Remembered answers

- **Decision:** two tables, per house: what each table was, found by its column titles; and what each old name became, found by kind (category, must, income) and name.
  - They're saved with the import, in the same transaction. Leaving saves nothing.
  - The latest answer wins. Names ignore case and extra spaces.
  - A match whose category was deleted, or whose member isn't active, isn't offered (AC-6.2).
- **Corrected tables (T012):** a table is saved under its titles as corrected. The next time, a table Homi finds is filled in also when its titles are in another row, or when it's several remembered tables side by side, provided that every titled column belongs to one.
- **Erasure:** an income label can hold a person's name. There's no procedure yet for erasing a house member; the runbook gets a line that it must delete that person's matches for good.

## R10. Testing

- **The fake Google** (spec 011, R13) gets the chooser page, tokens without a lasting part, and reading cells with merges. Tests can make it cancel, refuse, expire or lose the file.
- **Made-up sheets only:** `tests/fakes/old-sheets.ts` builds three sheets: the three-table month in Hebrew, a second month with one new name, and one with every kind of unsure or left-out row. The owner's real sheet is never copied, not even its amounts.
- **A sample to try by hand:** the quickstart has a small made-up table to paste into a new Google Sheet.

## R11. Processor time

No scheduled job, no polling, no webhook, and no change to the request proxy: **0 calls a day when nobody is importing**, on production and test. One month is about six requests, so a year is about 75.

## R12. Never writing to a chosen sheet

- **What was checked (2027-01-02, in the code):** the app has three calls that change a file in Drive: creating a spreadsheet, rewriting Homi's own tabs, and moving one to the trash. All three get their file id only from a spreadsheet Homi created itself (the create call's own answer, kept in `google.spreadsheets`). Nobody can type or choose an id there.
- **The fact to know:** `drive.file` has no read-only version, so Google itself would allow Homi to edit a chosen file, and its screen says so. The read-only permission that exists covers all of a person's spreadsheets and is a sensitive one, with Google's review. Seeing everything is worse for privacy than promising not to write to one file.
- **Decision:** make it impossible in Homi's own code, in four layers:
  1. the import gets `SheetReader`, a client with two functions, both GET. It has no method that takes a body, and the import's code never receives the client that can write;
  2. a chosen file's id is never saved in `google.spreadsheets`, the only place the export takes ids from. `finance.imports` keeps it for display only;
  3. a test fails if a file of the import uses the writing client, or if `SheetReader` sends anything but GET;
  4. the fake Google records every request. After importing, correcting, failing, undoing, exporting, refreshing and disconnecting, the tests check that the chosen file got only GET requests and is the same (AC-7.5, SC-006).
- **For complete certainty**, an adult can import from a copy of the old spreadsheet; it works the same.

## R13. One month, chosen by the adult

- **Decision:** the first step asks for the month and year, empty until chosen, and for one tab. The month is sent once with the import; rows carry only a day. So a row can't land in another month, whatever the sheet says.
- **Full dates:** only the day is used. With the month known, 03/04 is read in the way that fits it; if neither fits, the row is unsure.
- **Nothing is suggested from names** of files or tabs, as the product owner asked. This also removes a source of mistakes.
- **Alternative:** several months in one import (the first version). Dropped at the product owner's request.

## R14. The review

- **Decision:** a step between the matching and the preview, in the page like the rest (R4). Each unsure row has no decision at first, and the step can't be passed until all have one. A group can be decided at once.
- **Unsure means** Homi can't read the row with certainty, or importing it may be wrong: the list in AC-3.9. Rows that clearly aren't expenses (empty, no amount, zero, a total) are only listed in the preview, so the review stays short.
- **Correcting** covers amount, day, category, description and must or nice-to-have. An unreadable, negative or foreign amount and an impossible day must be corrected or left out.
- **Why before saving:** nothing doubtful ever counts in the house's totals. An imported expense can still be changed later like any other.
- **Alternative:** import everything and mark the doubtful ones to check later. It would put wrong numbers in the totals, and add a state that every money screen has to know.

## Sources

- [Google Picker for desktop and redirect use](https://developers.google.com/workspace/drive/picker/guides/overview-desktop): `trigger_onepick`, `mimetypes`, `picked_file_ids`, `drive.file` only.
- [Google Picker for the web](https://developers.google.com/workspace/drive/picker/guides/web-picker): scripts, frame and API key of the fallback.
- [Drive API scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth): `drive.file` covers files chosen with Google's chooser, and is non-sensitive.
- [OAuth for web servers](https://developers.google.com/identity/protocols/oauth2/web-server): `access_type`, `state`, permissions shared by a project's clients.
- [spreadsheets.get](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/get), [cells](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/cells), [sheets](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/sheets), [date format](https://developers.google.com/workspace/sheets/api/guides/formats), [limits and price](https://developers.google.com/workspace/sheets/api/limits).
