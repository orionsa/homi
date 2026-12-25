# Research: Export money to Google Sheets

Decisions for [plan.md](plan.md), each with its reason and what else was considered. Google's rules were checked on 2026-12-22 against Google's own documentation (sources at the end).

## R1. A new `google` module

- **Decision:** a new module, `src/modules/google`, with its own schema `google`. It owns the adult's connection to Google, the stored access, the spreadsheets Homi made, and their runs. Phase 2's Google Calendar sync (item 2) will add its tables here, using the same connection pattern.
- **It reads money only through finance's index file**: one new read, `getMonthsForExport` (R7). Finance knows nothing about Google.
- **Constitution amendment 3.1.0**: principle II names the modules, so `google` is added to the list in this PR (a minor version: a module added, no principle changed).
- **Alternatives:**
  - **Inside `finance`**: finance would hold Google credentials and network code, and Calendar sync would need them in `tasks` too.
  - **A module named `export`**: too narrow once Calendar sync uses the same Google connection.

## R2. Asking Google for Drive access, apart from sign-in

- **Decision:** Homi runs its own Google authorization, separate from Supabase sign-in, the first time an adult taps "Connect Google Drive".
  - **The permission:** `drive.file` ("see, edit, create and delete only the specific Google Drive files you use with this app"), plus `openid` and `email`, to show which account is connected (AC-1.2, AC-6.2). Nothing else.
  - **The flow:** authorization code with PKCE and the client secret, `access_type=offline` (so Homi gets a refresh token for the nightly refresh) and `prompt=consent select_account` (so Google always returns one, even on a second connect, and offers a choice of account).
  - **A new OAuth client in the same Google project, "Homi Drive"** (web application). Its ID and secret live in Vercel (R12). The sign-in client stays untouched in Supabase's settings.
- **No Google review needed.** `drive.file`, `openid` and `email` are non-sensitive scopes, which need only the basic verification the app already passed when it was published (2026-12-09). The project already lists `drive.file` for the backup client (accounts-setup runbook, 3.4).
- **Why not through Supabase sign-in** (asking for `drive.file` while signing in again): it would sign the person in again as whichever Google account they pick, so connecting a different account than the one they use for Homi (spec, Assumptions) would switch who's signed in. And Supabase hands over Google's refresh token only once, in the browser's session exchange.
- **Alternatives:**
  - **The broader `spreadsheets` scope**: sensitive, so Google's review; and it reaches every spreadsheet the person has.
  - **The Google Picker**: only needed to open files Homi didn't make; Homi only writes its own.

## R3. Where Google sends the person back

Google accepts only exact return addresses, no wildcards, and every pull request's preview has its own address.

- **Decision:**
  - **Production and local:** Google returns to `/google/callback` on the same address.
  - **Previews:** Google returns to `/google/callback` on the **fixed test address** (`homi-git-test-…vercel.app`, architecture "Environments"). That page doesn't finish the connection itself: it passes Google's one-time code on to `/google/callback` of the preview the person started from, which finishes it.
  - A preview knows the fixed test address from its `VAPID_SUBJECT` setting (T006), and that page works out the project's preview pattern from its own `VERCEL_BRANCH_URL`.
  - Three return addresses are registered with Google, never more (R12).
- **Why it's safe:**
  - The preview address travels inside `state`, signed with HMAC by the server (key derived from `GOOGLE_TOKEN_KEY`, R4). The passing on happens only on the test environment (`HOMI_ENV=test`), and only to an address on the project's own Vercel preview pattern.
  - The code alone is useless. Using it also needs the PKCE verifier, kept in an HTTP-only cookie on the preview the person started from, and the client secret, which only Homi's server has.
  - `state` also carries a random value that must match a second HTTP-only cookie (10 minutes), so a link from someone else can't attach their Google account to your Homi.
- **Alternatives:**
  - **Testing export only on the fixed test address**: the owner tests each pull request on its own preview before merging.
  - **A new return address for every preview**: Google's list is changed by hand.

## R4. Keeping the refresh token secret

- **Decision:**
  - **Encrypted by Homi's server** with AES-256-GCM from Node's own `crypto` (no package), using `GOOGLE_TOKEN_KEY`, 32 random bytes, a different value in each environment (R12).
  - **Bound to its row:** the encryption's associated data is the connection's id and member id, so a stored value can't be moved to another person's row.
  - **What's stored:** a key version, the IV, the tag and the ciphertext.
  - **The access token** (valid one hour) is never stored. It's fetched for each export or refresh and dropped.
- **Where it lives:** its own table, `google.drive_tokens`, with **no grants to the signed-in role at all**. The adult's own requests read it through one security-definer function that answers only for the caller's own connection in their current house (`google.my_drive_token()`). The nightly job reads it as the service role.
- **The audit log never holds it:** the table's audit trigger writes `[secret]` instead of the value. Every change is still logged.
- **Ending a connection empties it:** disconnecting, leaving, removal and lost access set the value to null and record when. The row stays, so the history is kept, but no secret does. **Homi doesn't ask Google to revoke the token** (changed with the task list, 2026-12-25): Google ends the access of every client in the same Google Cloud project, and the nightly backup's client ("Homi backup") is in it. Disconnecting with the account that holds the backups could stop them. A person can remove Homi's access in their Google account.
- **Never in a log or a browser:** the value is never returned by a module function used by a screen, and log redaction covers it. SC-005's tests check responses, server logs and page HTML for the decrypted token and the ciphertext.
- **Backups** hold only the ciphertext; the key isn't in the database. Changing the key means every adult reconnects; the runbook says how.
- **Alternatives:**
  - **Supabase Vault**: the secret is readable by anyone who can read the vault's view, the job's service role included. It also has no binding to a row, and doesn't run the same way in tests.
  - **`pgcrypto` with the key in a database setting**: the key would then sit next to the data, in the same backups.

## R5. Talking to Google without a package

- **Decision:** plain `fetch` to five Google endpoints, each answer checked with Zod:
  - the token endpoint (exchange the code, refresh);
  - Sheets `spreadsheets.create` and `spreadsheets.batchUpdate`;
  - Sheets `spreadsheets.get` (only the tab list and Homi's markers);
  - Drive `files.get` (`trashed`) and `files.update` (trash a failed export).
  - Each call has a 20-second limit. A 429 or 5xx answer is retried twice with growing waits, as Google advises. A 5xx can hide work that was done, so making a spreadsheet and trading the code are retried only on 429 and 503, and a refresh reads the tab list again before each new try. One case stays: if Google makes a spreadsheet but its answer never arrives, Homi doesn't know its id, so it can't move it to the trash.
- **The browser's security policy doesn't change:** only Homi's server talks to Google. The browser just follows Homi's own "Connect" link, which redirects to Google's page.
- **One small interface, `GoogleClient`, with two implementations:** the real one, and a fake for tests (R13).
- **Alternatives:**
  - **The `googleapis` package**: tens of megabytes and many dependencies, for five calls.
  - **`google-auth-library`**: it still needs Sheets calls written by hand.

## R6. Writing the spreadsheet

- **Decision:**
  - **Export now** is one `spreadsheets.create`: the title, the language's direction (`rightToLeft` for Hebrew), and every tab with its cells, in one call. The layout is in [contracts/sheet-layout.md](contracts/sheet-layout.md).
  - **A refresh** reads the tab list, then makes one `batchUpdate`: it rewrites each of Homi's tabs in place, adds the months that are new and deletes those no longer exported. (Changed in T005's review: deleting a tab and making it again would turn the adult's own formulas that point at it into errors for good.) Google applies a `batchUpdate` all at once or not at all, so a failure leaves the spreadsheet as it was.
  - **Homi's tabs are found by a marker** (developer metadata `homi-tab`), not by name, so a renamed tab is still found (AC-3.4) and the adult's own tabs are never touched. If two tabs have the same marker, the first is Homi's; the other is a copy the adult made.
  - **Cell values:** amounts are numbers in shekels, with a `₪#,##0.00` format; agorot ÷ 100 is exact in a two-place decimal. Dates are date values with a date format. Text is never a formula: values are sent as typed values, not entered as text.
- **Within Google's limits:** an export is 1 write; a refresh is 2 reads and 1 write. The limit is 60 a minute per user and 300 per project, with no daily cap. A few houses' nights are far below it, with no billing account (R14).
- **Alternatives:**
  - **Rewriting cells in place**: many calls, and a half-written state if one fails.
  - **A new spreadsheet each night**: the link would change, against AC-3.2.

## R7. Reading the money: the same numbers as Homi

- **Decision:** finance adds one public read, `getMonthsForExport(tx, { from, to })`.
  - **Rows:** for each month, its expense rows and unpaid bills' parts, with paid, refunded, final cost, payment method, store, tags and status.
  - **Totals:** each month's totals from `monthTotals`, the function spec 003's summary and spec 009's dashboard already use (decision #89). So every exported total equals Homi's to the agora (SC-001, AC-2.2).
  - **Also returned:** the house's first month with data (`firstMonth`, as the trend uses), categories in the house's order, budgets per month and income rows.
- **Runs as the adult**, in a transaction with their own identity (`withUserTransaction`), for Export now and for the nightly refresh alike. Row Level Security and finance's own adult check then apply. Someone who left or was removed reads nothing. The job never reads money as the service role.
- **Alternatives:**
  - **Composing the screens' queries** (`listMonthExpenses`, `getMonthSummary`, …): one call per month per query, and they lack paid, refunded, method and tags.
  - **Google reading from Homi**: no.

## R8. Export now, after the answer

- **Decision:**
  - **The action:** "Export now" saves a run as `running` and answers at once. The work continues after the response (Next.js `after`). It runs in its own short transactions: read the money, create the spreadsheet, record the result. No transaction stays open while Google answers.
  - **The screen:** while a run is going, it reloads its own state every 3 seconds (`router.refresh`), and shows the result if the adult comes back later (AC-1.7).
  - **One run at a time per adult:** a unique index on running runs. A run older than 10 minutes counts as failed, so a crash can't block the button for good.
  - **A failed create** (Google answered, but writing failed) moves that spreadsheet to the Drive's trash, and the run says "failed" with "Try again" (AC-1.8).
- **Time limit:** on Vercel Hobby a function may run for up to 300 seconds. A house with 3 years of money is about 1 write, well under SC-002's 1 minute.
- **Alternatives:**
  - **Waiting in the request**: a slow Google would hang the page.
  - **A queue table and a job each minute**: more moving parts for a few exports a month.

## R9. The nightly refresh

- **Decision:**
  - **A new job, `google-sheets-refresh`, hourly at minute 45.** It runs its own transactions (an `OwnTransactionsJob`, as `notifications-send` does), since it waits on Google.
  - **What it picks:** in each run, spreadsheets kept up to date that haven't been refreshed since today's 03:00 in their house's time zone, once that time has passed (AC-3.8). At most 20 a run; the next hour takes the rest. So a refresh happens once a night, a little after 03:00. It skips deleted houses (AC-5.2), and members who left or were removed (AC-6.3).
  - **One try a night:** a spreadsheet whose refresh was already tried since that 03:00, whatever the result, waits for the next night. Otherwise an hourly job would count three failures in three hours, against AC-4.3.
  - **Within the job's time limit:** the job address's limit goes from 60 to 300 seconds, and the job starts no new refresh after 200 seconds. What's left is taken the next hour.
  - **What a failure means** (AC-4.1–4.3):

    | Google's answer | Meaning | What Homi does |
    | --- | --- | --- |
    | `invalid_grant` when refreshing, a 401 after a fresh token, or a 403 that says the permission itself is missing | Access is gone | Stop, empty the token, turn off "Keep it up to date", notify once |
    | `files.get` gives 404 or `trashed: true`, or a 403 about that one file | The spreadsheet is gone | Stop, turn off, notify once |
    | 429, 5xx, a network error, the time limit, any other 403 (a full Drive, a limit, no reason given), an answer Homi doesn't expect, a fault of Homi's own, or money from over 10 years back (a mistyped year; product owner, 2026-12-25) | Temporary | Count the night; notify on the 3rd in a row, and keep trying |

  - **Recorded:** each refresh is a run row (R10 in data-model.md), and the spreadsheet's last result, which the export screen shows (AC-3.7).
  - **In production while `export` is off, it does nothing**, as other jobs do.
- **Alternatives:**
  - **A daily Supabase Cron job at 03:00 UTC**: that's 05:00 in Israel in winter but not "after midnight on the house's clocks" for every house. And one missed run waits a whole day.
  - **Refreshing on every change**: the owner chose nightly.

## R10. The notification

- **Decision:** a new type, `sheets_export_failed`.
  - **Who gets it:** only the adult whose copy failed.
  - **Text:** "Your Homi spreadsheet couldn't be updated", opening `/money/export`, with no buttons.
  - **Setting:** listed in Profile → Notifications as "Google Sheets export", while `export` is released (AC-4.4). As always it's kept in the list (spec 008).
  - **Sent by the `google` module** through `notifications.enqueue`, in the same transaction that records the failure. Deduplicated per spreadsheet and failure, so a stopped copy is told once.
- **Alternatives:**
  - **An email**: Homi sends no email.
  - **Only the export screen's message**: the adult would never see it if they don't open it (SC-004).

## R11. Leaving, removal, disconnecting, erasure and deleted houses

- **Decision:**
  - **`google.releaseMember(tx, memberId)`** is called by the leave and remove actions, next to `notifications.releaseMember`, in the same transaction (AC-6.3). It turns off "Keep it up to date", ends the connection and empties its token, through a database function, since an admin removing someone can't touch that person's rows (as `notifications.release_member`). Google isn't asked to revoke it (R4).
  - **Disconnect** (AC-6.5) does the same for the adult themself.
  - **Erasure:** `google.eraseMember(tx, memberId)` and the database function `google.erase_member` (service role only) remove the person's connections, tokens, spreadsheets' records and runs, with their audit entries. The runbook gets a section, as notifications and documents have. The spreadsheets in their Drive are theirs (AC-6.4).
  - **A deleted house:** the job skips it (AC-5.2). If the house is restored within 30 days, refreshing simply continues.
  - **The delete-house screen** offers "Export the money to Google Sheets first" as a link to `/money/export` (AC-5.1), while `export` is released.

## R12. What the owner sets up

Needed before the task that connects Drive (plan, build step 3), not before.

| Where | What |
| --- | --- |
| Google Cloud, Homi project → APIs & Services → Library | Enable **Google Sheets API** and **Google Drive API** |
| Google Auth Platform → Data access | Check `…/auth/drive.file` is listed (it is, for the backup); add `openid` and `…/auth/userinfo.email`. All non-sensitive: no review |
| Google Auth Platform → Clients → Create client | Web application, **Homi Drive**. Three authorised return addresses: `https://<production address>/google/callback`, `https://homi-git-test-<scope>.vercel.app/google/callback` and `http://localhost:3000/google/callback`. Copy the ID and secret to your password manager |
| Vercel → Environment variables | `GOOGLE_DRIVE_CLIENT_ID` and `GOOGLE_DRIVE_CLIENT_SECRET` (Production and Preview, same values); `GOOGLE_TOKEN_KEY`, a different one for Production and for Preview (`openssl rand -base64 32`) |
| `.env.local` (optional) | The same three, with a local `GOOGLE_TOKEN_KEY`, only to try real Google locally. Without them, local runs use the fake Google (R13) |

The accounts-setup runbook gets these steps as a new part.

## R13. Testing without Google

- **Decision:** a fake Google: a small HTTP server in `tests/fakes/google-server.ts`, no package, started by Playwright and by the integration tests.
  - **What it does:** it answers the five endpoints and draws a plain "Allow / Cancel" page for the consent step. It keeps spreadsheets in memory, with a read-only inspection address for tests.
  - **Pointing at it:** Homi's Google addresses come from settings that default to Google's (`GOOGLE_ACCOUNTS_URL`, `GOOGLE_API_URL`). They're for local runs only; the app refuses to start with them set in production or on previews, as with `HOMI_FAKE_PUSH`.
  - **By hand:** `npm run fake:google` starts it for `npm run dev`, with a plain page showing each spreadsheet's tabs, and `npm run google:next-night` makes the local database's spreadsheets due again, so the nightly job can be tried at any hour.
  - **Test controls:** tests can make the fake refuse access, trash a file, answer 429 or 500, or be slow. That covers every row of R9's table and AC-1.3 and AC-1.8.
  - **Real Google** is checked by the owner on the preview: connecting, Export now, Keep it up to date, and then disconnect (quickstart).
- **The month layout** (AC-2.x) is tested on the cells the fake received, against Homi's month totals (SC-001), for every month of the seeded house.
- **Alternatives:**
  - **Mocking `fetch` in each test**: tests would know too much about the calls, and e2e would still need a consent page.
  - **Real Google in CI**: it needs secrets and a real account, and it's flaky.

## R14. Free tiers and the new service

- **Google Sheets and Drive APIs** are free under the standard tier, with no billing account. The limits are per minute (60 writes a minute per user, 300 a minute per project), with no daily cap. This is a new external service, so it gets decision #97 in this PR (constitution, principle V; CLAUDE.md).
- **Refresh tokens:**
  - They don't expire for a published app.
  - They do lapse after 6 months unused, but the nightly refresh uses them every night. A copy that's turned off doesn't need one.
  - Google keeps at most 100 per Google account per client, which isn't reachable here.
- **Vercel and Supabase:** one extra hourly call, and a few kilobytes per spreadsheet in the database.

## Sources

- [Using OAuth 2.0 for web server applications](https://developers.google.com/identity/protocols/oauth2/web-server), "Token revocation" (checked 2026-12-25): revoking covers all clients of the project.
- [Choose Google Drive API scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth): `drive.file` is non-sensitive and needs only basic verification.
- [Choose Google Sheets API scopes](https://developers.google.com/workspace/sheets/api/scopes) and [spreadsheets.create](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/create): `drive.file` is accepted to create spreadsheets.
- [Sheets API usage limits](https://developers.google.com/workspace/sheets/api/limits): 300 a minute per project, 60 a minute per user, no daily cap; back off on 429.
- [Usage tiers and quotas](https://developers.google.com/workspace/guides/quota-usage-tiers): the standard tier is free, with no billing account.
- [Using OAuth 2.0 to access Google APIs](https://developers.google.com/identity/protocols/oauth2): refresh tokens lapse after 6 months unused; at most 100 per account per client; 7 days in Testing.
