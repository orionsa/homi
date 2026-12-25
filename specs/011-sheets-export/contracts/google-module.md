# Contract: the `google` module and finance's new read

What `src/modules/google/index.ts` exports, and the two functions finance adds. Every function takes the request's transaction `tx`, unless it says it runs its own. Inputs are checked with the module's Zod schemas. Errors are `GoogleError` with a code.

## google: reads

| Function | Returns |
| --- | --- |
| `getExportScreen(tx, settings)` | Everything the export screen shows for the signed-in adult: `{ connected: { email } \| null, accessLost, latest: { url, keepUpToDate, lastRefreshedAt, lastResult, stoppedAt } \| null, running, updating, lastExport: "ok" \| "failed" \| null, money }`. `accessLost` says the last connection ended because Google no longer lets Homi in; `lastExport` is how the last export since connecting ended. `money` is `ok`, `nothing`, or `too_long` with the first month (`rules/export-range.ts`: up to 120 months). `settings` gives the address spreadsheets open at. It never includes a token. |

## google: commands (the signed-in adult)

| Function | What |
| --- | --- |
| `connectDrive(tx, { email, refreshToken }, tokenKey)` | Ends any active connection of the caller (its token emptied, its kept spreadsheet turned off), makes a new one, and stores the token through `google.save_drive_token`, encrypted here because the encryption is bound to the new connection's id. |
| `startExport(tx)` | Checks there's money to export and no run going. Saves a `running` run and returns its id. A run going for over 10 minutes is marked `failed` first. Errors: `nothing_to_export`, `too_many_months`, `not_connected`, `already_running`. |
| `runExport(db, runId, user, client, tokenKey)` | **Runs its own transactions**, and never throws: how it went is on the run. As the adult, it reads the months (`finance.getMonthsForExport`) in one `repeatable read` transaction, creates the spreadsheet through `client`, saves the spreadsheet row, moves "Keep it up to date" over to it if it was on (AC-3.9), and finishes the run. On failure it trashes a spreadsheet it couldn't record (research R8). Lost access, or a stored token this server can't open, ends the connection. Called after the response. |
| `setKeepUpToDate(tx, on)` | For the latest spreadsheet of the connected account; `not_connected` or `no_spreadsheet` without one. Turning it on resets `failed_nights` and `stopped_at`, and withdraws a waiting `sheets_export_failed`. |
| `disconnectDrive(tx)` | Ends the caller's connection (`disconnected`), empties its token, turns off "Keep it up to date". |

## google: for other modules and the app layer

| Function | Who calls it | What |
| --- | --- | --- |
| `releaseMember(tx, memberId)` | The leave and remove-member actions, next to `notifications.releaseMember` (research R11) | Ends the member's connection (`left` or `removed`), empties its token, turns off "Keep it up to date". Runs through `google.release_member` (security definer: an admin of the house, or the member themself). |
| `eraseMember(tx, memberId)` | The one erasure path (account-erasure runbook) | Calls `google.erase_member`. |

## google: the job

| Function | What |
| --- | --- |
| `refreshDue(db, { client, tokenKey })` | **Runs its own transactions.** As the service role it only looks for up to 20 spreadsheets due tonight (research R9) and whose login each belongs to (`identity.listLoginsForJobs`); it then refreshes each as its adult, one after the other, starting none after 200 seconds. A refresh that was cut off (running for over 10 minutes) is closed and counted as a failed night by the next hour's run, or by an export that starts first. Before writing it looks once more whether the copy is still kept. It records each result, ends connections whose access is lost, and enqueues `sheets_export_failed` as the table in R9 says. The job `google-sheets-refresh` in `src/lib/jobs/` calls it, with the switch check. |

## google: Google itself (`src/modules/google/client/`)

`GoogleClient` is an interface with two implementations: `httpGoogleClient(settings)` (real) and the fake used by tests (research R13).

| Method | Google endpoint |
| --- | --- |
| `exchangeCode(code, verifier, redirectUri)` | `POST oauth2/token` (authorization code) → `{ refreshToken, email, filesAllowed }`; the last is false when the Drive permission was unticked |
| `accessToken(refreshToken)` | `POST oauth2/token` (refresh) → `{ accessToken }` or `access_lost` |
| `createSpreadsheet(accessToken, workbook)` | `POST sheets/v4/spreadsheets` → `{ fileId }` |
| `replaceHomiTabs(accessToken, fileId, workbook, beforeWrite?)` | `GET sheets/v4/spreadsheets/{id}?fields=sheets.properties,sheets.developerMetadata`, then one `POST …:batchUpdate` that rewrites Homi's tabs in place; `beforeWrite` runs right before that `POST`, so a copy stopped meanwhile isn't written |
| `fileState(accessToken, fileId)` | `GET drive/v3/files/{id}?fields=trashed` → `present`, `trashed` or `gone` |
| `trash(accessToken, fileId)` | `PATCH drive/v3/files/{id}` with `{ trashed: true }` |

Every answer is checked with Zod. Errors are sorted into `access_lost`, `gone` and `temporary` (with a short code). Google's message text is never logged or stored.

## google: rules (pure, `src/modules/google/rules/`, each with unit tests)

| Rule | What |
| --- | --- |
| `workbook.ts` | `buildWorkbook({ house, madeBy, updatedAt, keepUpToDate, money }, language, labels)`: the tabs and cells of [sheet-layout.md](sheet-layout.md), with the `homi-tab` markers. |
| `token-crypto.ts` | `seal(token, key, binding)` and `open(secret, key, binding)`: AES-256-GCM with a key version and associated data (research R4). |
| `state.ts` | Signing and checking `state`; the preview-address pattern (research R3). |
| `due.ts` | Whether a spreadsheet is due tonight, from the house time zone, `last_refreshed_at` and the last try (research R9). |
| `failure.ts` | What a failure does: stop, count or notify (research R9's table). |

## identity: one new read

| Function | Returns |
| --- | --- |
| `listLoginsForJobs(tx, memberIds)` | For a job's system transaction: `{ memberId, userId, timeZone }` of those members who are active adults in a house that isn't deleted. The others are left out, so the job skips them. |

## finance: two new reads

| Function | Returns |
| --- | --- |
| `getFirstMonth(tx)` | The house's first month with an expense or income, or null: the same as `firstMonth` below, without reading the money. Adults only. |
| `getMonthsForExport(tx, { from?, to })` | For the signed-in adult's house: `{ firstMonth, categories (house order, names, colours), months: [{ month, expenses: [{ date, description, isMust, paid, refunded, final, payer, method, store, tags, status, categoryId }], income: [{ date, description, member, amount }], totals (monthTotals), notYetReal, budgets: { categoryId: amount }, budgetTotal }], overall: { income, expenses, left, notYetReal } }`. `notYetReal` is expected and estimated together, `budgetTotal` the month's budgets together (null when none), and `overall` all the months together, so the spreadsheet adds nothing up. `from` defaults to `firstMonth`, and is never earlier than it; with no `firstMonth`, or one after `to`, there are no months. `payer` is `{ name, former }`, or null for an erased person; an income's `member` is that or `"household"`. Amounts are in agorot. The totals are exactly `monthTotals`' (decision #89). Adults only. |
