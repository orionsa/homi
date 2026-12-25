---
description: "Tasks for spec 011 — Export money to Google Sheets"
---

# Tasks: Export money to Google Sheets

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/routes.md](contracts/routes.md), [contracts/google-module.md](contracts/google-module.md), [contracts/sheet-layout.md](contracts/sheet-layout.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution IV).
- Every acceptance criterion appears in the name of at least one automated test, with the spec number first: `"011 AC-3.4 a refresh keeps the adult's own tab"` (decision #54).
- `npm run check:ac` requires a criterion's test once a ticked task lists it under **Covers**, and every criterion once all tasks are ticked.
- No manual-only exceptions, and nothing needs a real phone.
- Automated tests never call Google: they use the fake Google of T005 (research R13). Real Google is the owner's check on a preview.

**Organization**: one task = one pull request on branch `011-sheets-export/<task-id>` into `main`, or a batch of consecutive tasks when the product owner calls `/batch-tasks`. Tasks follow the plan's build order. User Story 6 (only the house's adults, only their own Drive) is built into every task and checked across everything in T017.

**"(… part)" in Covers**: the task builds and tests that part of the criterion; a later task finishes it. The test it adds already carries the criterion's id.

**Release switch** (`export`):
- `/money/export`, `/google/connect` and `/google/callback` call `requireReleased("export")` and `requireReleased("finance")`; every new action checks both.
- The Money settings row, the delete-house offer and the notification setting show only when both are released.
- The job does nothing in production while either is off.
- Locally and on previews every switch is on.

**Owner first**:
- **T001–T006 need nothing from you.**
- **Before you test T007 with real Google:** the Google Cloud and Vercel setup, with the guide T005 adds to the accounts-setup runbook.
- **T006 must be merged before T007 can be tried with real Google.** On a preview, Google returns to the fixed test address, which runs `main`; it can pass the code on to your preview only once T006 is there (research R3). So a batch should end at T006.
- **Use a Google account other than the one that holds the nightly backup** (research R4).

**How to read a task**: the checklist line says what and where. The indented block says what must be merged first (**Blocked by**), which acceptance criteria it covers, the files, its own acceptance criteria, its tests, and the steps you run before ticking the pull request's checklist.

---

## Phase 1: Setup

No setup task. The plan (PR #154) and this list are the setup. No new package (plan, Technical Context).

---

## Phase 2: Foundational (tables, rules, the money, the layout, Google)

**Purpose**: everything the screens stand on. Nothing visible in production.

**Independent test**: `npm run test:db && npm run test:unit && npm run test:integration` pass, including the new `011 AC-…` tests.

- [x] T001 Add the `google` schema, its four tables, policies, functions and token audit, and the `export` switch, in supabase/migrations/0040_google.sql
  - **Blocked by**: none
  - **Covers**: AC-3.6 (table part), AC-6.1 (database part), AC-6.3 (database part), AC-6.6 (database part)
  - **Files**:
    - supabase/migrations/0040_google.sql, supabase/tests/google.test.sql (new);
    - src/lib/db/types.ts (regenerated with `npm run db:types`);
    - src/lib/release-switches.ts (`FEATURES` gains `"export"`), tests/integration/release.test.ts;
    - scripts/db-types.ts, supabase/tests/conventions.test.sql (the `google` schema; the token table's own audit trigger is the check's one named exception), src/modules/README.md;
    - tests/integration/isolation.test.ts, tests/integration/fixtures.ts, tests/e2e/fixtures.ts (the four tables, and their clean-up).
  - **Acceptance criteria**:
    - The four tables, each through `platform.enable_household_table`, with the field rules in [data-model.md](data-model.md):
      - `drive_connections.member_id`, `drive_connections.google_email`, `drive_connections.connected_at`, `drive_connections.ended_at`, `drive_connections.ended_reason`;
      - `drive_tokens.connection_id`, `drive_tokens.secret`, `drive_tokens.cleared_at`;
      - `spreadsheets.member_id`, `spreadsheets.connection_id`, `spreadsheets.google_file_id`, `spreadsheets.language`, `spreadsheets.keep_up_to_date`, `spreadsheets.last_refreshed_at`, `spreadsheets.last_result`, `spreadsheets.failed_nights`, `spreadsheets.stopped_at`;
      - `export_runs.member_id`, `export_runs.spreadsheet_id`, `export_runs.kind`, `export_runs.started_at`, `export_runs.finished_at`, `export_runs.result`, `export_runs.months`, `export_runs.error_code`.
    - The three unique indexes: one active connection, one kept spreadsheet and one running run per member.
    - Own-member policies on three tables; no grants on `drive_tokens` to `authenticated` or `anon`.
    - `google.my_drive_token()`, `google.save_drive_token(connection, secret)` and `google.release_member(member)`, each `security definer` with its own caller check (data-model.md).
    - `google.write_token_audit()` writes `"[secret]"` in place of the value, before and after.
    - The audit log shows these tables' history only to the person it belongs to, and the token table's to nobody.
    - `platform.release_switches` row `export`, off.
  - **Tests**:
    - pgTAP: each check, composite key and unique index refuses a bad row; an ended connection, a turned-off spreadsheet and a finished run free their index.
    - pgTAP "011 AC-3.6 each adult can keep one spreadsheet up to date, and two adults of a house one each".
    - pgTAP "011 AC-6.6 the signed-in role can't read the token table, my_drive_token answers only the caller's own, and the audit log holds [secret]".
    - pgTAP "011 AC-6.3 release_member ends the connection and empties the token, for an admin of the house or the member themself only".
    - pgTAP: an adult can't read another adult's connection, spreadsheets or runs in the same house; no hard delete.
    - Integration "011 AC-6.1 a member of House A can't read or change House B's connections, spreadsheets or runs".
    - The convention test passes for all four tables.
  - **How to test manually**: `npm run db:reset && npm run test:db`: passes. In local Supabase Studio, `google` has four tables and the switch `export` is off.

- [x] T002 [P] Add the google module's skeleton and its pure rules for the token, `state`, "due tonight" and failures, in src/modules/google/rules/
  - **Blocked by**: none
  - **Covers**: AC-3.8 (rule part), AC-4.1 (rule part), AC-4.2 (rule part), AC-4.3 (rule part), AC-6.6 (encryption part)
  - **Files**:
    - src/modules/google/index.ts, schemas.ts, errors.ts, current.ts (new, + tests);
    - src/modules/google/rules/token-crypto.ts, state.ts, due.ts, failure.ts (new, + tests);
    - .dependency-cruiser.cjs and the lint config, only if they list modules by name.
  - **Acceptance criteria**:
    - `seal` and `open` as research R4: AES-256-GCM, key version, a fresh IV each time, bound to the connection and member. The key is passed in, never read from settings here.
    - `state`: signed with HMAC using a key derived from the token key (never the same key as the encryption), refused after 10 minutes, and the preview-address pattern accepts only the project's own previews over https (research R3).
    - `due`: not refreshed since today's 03:00 in the house's time zone, that time has passed, and **no refresh tried since then either**, whatever its result (research R9).
    - `failure`: gone and lost access stop and notify; temporary failures count 1, 2, 3, notify on reaching 3 only, and never stop.
  - **Tests**:
    - Unit "011 AC-6.6 a sealed token opens only with its own key, connection and member".
    - Unit "011 AC-3.8 a spreadsheet is due once a night after 03:00 on the house's clocks" (Israel and New York, both clock changes).
    - Unit "011 AC-4.3 a failed try waits for the next night, and only the third failed night notifies".
    - Unit "011 AC-4.1 a missing or trashed spreadsheet stops the copy", "011 AC-4.2 lost access stops the copy".
    - Unit: a changed, expired or foreign `state` is refused; look-alike addresses (another Vercel project, http, a longer host name) are refused.
  - **How to test manually**: `npm run test:unit -- src/modules/google`: passes. Nothing visible changes.

- [x] T003 [P] [US2] Add finance's read of every month for the export, in src/modules/finance/queries/getMonthsForExport.ts
  - **Blocked by**: none
  - **Covers**: AC-2.2 (money part), AC-2.3 (money part), AC-2.4 (money part), AC-2.5 (money part), AC-2.6 (money part), AC-2.7 (money part), AC-2.10
  - **Files**: src/modules/finance/queries/getMonthsForExport.ts (new), src/modules/finance/index.ts, current.ts (+ current.test.ts: adults only), queries/monthTotals.ts (the first month, now its own function) and queries/loadBills.ts (an unpaid bill's payment method), tests/integration/finance-export.test.ts (new), tests/integration/finance-access.test.ts
  - **Acceptance criteria**:
    - Returns what [contracts/google-module.md](contracts/google-module.md) says, in agorot, for `from` (default: the first month) to `to`, without gaps.
    - Totals come from `src/modules/finance/queries/monthTotals.ts`, never a second calculation (decision #89).
    - `firstMonth` is null for a house with no money.
    - Adults only, under the caller's own row level security. The number of queries doesn't grow with the number of months.
  - **Tests** (integration, on the seeded house):
    - "011 AC-2.2 every month's rows add up to Homi's totals to the agora: income, expenses, left, each category, must and nice-to-have" (every seeded month; SC-001).
    - "011 AC-2.3 a refund is in its expense's month, with paid, refunded and final cost".
    - "011 AC-2.4 expected and estimated bills are marked and counted as Homi counts them".
    - "011 AC-2.5 a spread bill gives each month its share".
    - "011 AC-2.6 a month's budgets are returned with it".
    - "011 AC-2.7 a month without money is returned with zero totals".
    - "011 AC-2.10 deleted expenses and income aren't returned".
    - A kid's, outsider's or removed member's read is refused (finance-access.test.ts).
  - **How to test manually**: `npm run db:reset && npm run test:integration -- finance-export`: passes. Money's screens look as before.

- [x] T004 [US2] Build the spreadsheet's tabs and cells from the months, in src/modules/google/rules/workbook.ts
  - **Blocked by**: T002, T003
  - **Covers**: AC-2.1, AC-2.3, AC-2.4, AC-2.5, AC-2.6, AC-2.7, AC-2.8, AC-2.9
  - **Files**: src/modules/google/rules/workbook.ts (new, + workbook.test.ts), src/modules/google/sheet-labels.ts (new: its words in one language, together with Homi's own for categories, payment methods and statuses), messages/he.json and messages/en.json (`sheets.*`: the spreadsheet's own words), src/modules/finance/queries/getMonthsForExport.ts (+ tests/integration/finance-export.test.ts: the sums the sheet needs, so it adds nothing up itself), contracts/sheet-layout.md and contracts/google-module.md
  - **Acceptance criteria**:
    - `buildWorkbook(source, language, labels)` gives exactly [contracts/sheet-layout.md](contracts/sheet-layout.md): name, direction, tab order and names, `homi-tab` markers, columns, headings, totals and formats.
    - Totals are the numbers passed in; the workbook adds nothing up itself.
    - Agorot become shekels without rounding errors; text is always a text value, never a formula.
    - A hidden category with spending is listed; a category with nothing in the month isn't; people show as "Former member" or "Deleted member" as in Homi.
  - **Tests** (unit, he and en):
    - "011 AC-2.1 a month's tab lists expenses by category with totals, then income, then the month's totals".
    - "011 AC-2.3 …paid, refunded and final cost", "011 AC-2.4 …Expected and Estimate, and how much of the month they are", "011 AC-2.5 …its share of a spread bill", "011 AC-2.6 …the budget next to the category's total", "011 AC-2.7 …an empty month has a tab with zeros".
    - "011 AC-2.8 names, headings and direction follow the language; amounts are numbers and dates are dates".
    - "011 AC-2.9 About comes first and Overview second, with one row per month".
    - A description starting with `=` stays text; 0.10 + 0.20 shekels are written exactly.
  - **How to test manually**: `npm run test:unit -- workbook`: passes. The real spreadsheet can be looked at from T009.

- [x] T005 [P] Add the Google settings, the Google client, the fake Google and the setup guide, in src/modules/google/client/ and tests/fakes/google-server.ts
  - **Blocked by**: T002
  - **Covers**: AC-6.6 (log part)
  - **Files**:
    - src/modules/google/client/google-client.ts, http.ts, sheets-json.ts (the workbook in Google's form), settings.ts (new, + tests);
    - tests/fakes/google-server.ts, scripts/fake-google.ts (new); package.json (`fake:google`), playwright.config.ts (starts the fake, points the local copy at it, with a token key made for each run);
    - src/lib/env.ts (+ env.test.ts), .env.example (names only), scripts/setup-local.ts (a generated local token key and the fake's addresses);
    - scripts/check-vercel-env.ts (+ test): the client secret and token key must be Sensitive when set, and missing ones don't fail the check;
    - src/lib/log.ts (+ test), if a Google token gets past it today;
    - docs/runbooks/accounts-setup.md (the new part, research R12), specs/001-foundation/contracts/environment.md, README.md.
  - **Acceptance criteria**:
    - `GoogleClient` and `httpGoogleClient` as in [contracts/google-module.md](contracts/google-module.md): plain `fetch`, Zod on every answer, a 20-second limit, two retries on 429 and 5xx (only 429 and 503 for what isn't safe to do twice), errors sorted into `access_lost`, `gone` and `temporary` with a short code. There's no revoke call (research R4).
    - The three Google settings are optional everywhere, so the app starts without them; a part-set group is reported by name.
    - `GOOGLE_ACCOUNTS_URL` and `GOOGLE_API_URL` are refused in production and on previews.
    - A 403 is `access_lost` only when it says the permission is missing; a full Drive, a rate limit, a switched-off API or no reason at all is `temporary`, so nobody is disconnected by mistake.
    - The fake answers the token, Sheets and Drive calls, applies a `batchUpdate` all at once or not at all, and can be told to refuse access, trash a file, be busy, fail or be slow. It has the "Allow / Cancel" page and a plain page showing a spreadsheet's tabs.
    - Neither Google's message text nor any token is ever logged.
    - The runbook part lists every click of research R12, for someone who isn't a developer. It says never to commit the values and to use a Google account other than the backup's for testing. It has a "changing the token key" note (plan, flagged point 8).
  - **Tests**:
    - Integration (new tests/integration/google-client.test.ts): each method against the fake, each failure's kind, retries, and the time limit.
    - Unit "011 AC-6.6 no token or Google message reaches the log".
    - env.test.ts: missing settings are fine, a part-set group and fake addresses outside local runs are refused, and no value is printed.
  - **How to test manually**:
    1. `npm run setup:local`, then `npm run fake:google` in one terminal and `npm run dev` in another: both start.
    2. Read the new part of docs/runbooks/accounts-setup.md: each step is clear enough to follow.
    3. No checkbox, whenever it suits you before testing T007: do that setup.

**Checkpoint**: tables, rules, numbers, layout and Google calls are ready; no screens yet.

---

## Phase 3: User Story 1 — Export now (Priority: P1) 🎯 MVP, with User Story 2 — What a month's tab holds (Priority: P1)

**Goal**: an adult connects their Google Drive, taps "Export now" and opens a spreadsheet with a tab per month that matches Homi.

**Independent test**: quickstart, scenario 1.

- [x] T006 [US1] Connect Google Drive on the server: `connectDrive` and Google's round trip, in src/app/google/connect/route.ts and src/app/google/callback/route.ts
  - **Blocked by**: T001, T005
  - **Covers**: AC-1.2 (server part), AC-1.3 (server part), AC-6.2
  - **Files**: src/app/google/connect/route.ts, src/app/google/callback/route.ts, src/app/google/round-trip.ts (what both share; all new, tested in google-connect.test.ts), src/modules/google/commands/connect.ts, src/modules/google/client/consent.ts (new), src/modules/google/index.ts, tests/integration/google-connect.test.ts (new), src/proxy.ts (+ test: `/google/callback` is public), next.config.ts (`no-referrer` for both addresses, and the callback left out of the development server's log; tests/e2e/google-callback.spec.ts)
  - **Acceptance criteria**:
    - Both addresses behave as [contracts/routes.md](contracts/routes.md) says: the two short-lived cookies, PKCE, the signed `state`, and exactly `drive.file openid email` asked for.
    - On the test environment only, a code for another of the project's previews is passed on to it with `code` and `state` unchanged; this works without a signed-in Homi user there. Anything else is refused.
    - If the person unticked the Drive permission on Google's screen, nothing is saved and it counts as refused.
    - Connecting while connected ends the old connection (`disconnected`) and turns off its kept spreadsheet.
    - Neither the code, `state` nor any token is logged; the answers aren't cached and send no referrer.
  - **Tests**:
    - Integration "011 AC-1.2 agreeing saves the connection, its address and an encrypted token".
    - Integration "011 AC-1.3 cancelling, or leaving out the Drive permission, saves nothing".
    - "011 AC-6.2 Google is asked only for the files Homi creates and the account's address".
    - A wrong cookie, an expired or changed `state`, a second use, and a caller who is a kid, has no house or is signed out: refused, nothing saved.
    - Passing on: only on the test environment, only to the project's previews; production and local never do.
  - **How to test manually**: `npm run test:integration -- google-connect`: passes. The screen that uses this comes in T007. **Merge this before testing T007 on a preview** (see "Owner first").

- [x] T007 [US1] Add the export screen with connecting, and its row in Money settings, in src/app/(app)/(shell)/money/export/page.tsx
  - **Blocked by**: T006. **Real Google on a preview** also needs the owner's setup (T005's runbook part).
  - **Covers**: AC-1.1, AC-1.2, AC-1.3, AC-1.5, AC-6.7 (pages part)
  - **Files**:
    - src/app/(app)/(shell)/money/export/page.tsx, ExportPanel.tsx (new), src/app/(app)/(shell)/money/settings/page.tsx (the row);
    - src/modules/google/queries/export-screen.ts, src/modules/google/rules/export-range.ts, run.ts (new, + test), src/modules/google/index.ts, src/modules/finance/queries/getFirstMonth.ts (new), src/ui/components/Button.tsx (`external`);
    - messages/he.json, messages/en.json (`export.*`);
    - tests/e2e/export.spec.ts, tests/e2e/production/export.spec.ts, tests/integration/google-screen.test.ts (new).
  - **Acceptance criteria**:
    - `getExportScreen` as in [contracts/google-module.md](contracts/google-module.md); it never returns a token.
    - The screen shows what's exported, where, and that Homi sees only the files it creates; then "Connect Google Drive", or "Connected as <address>".
    - With no money yet it says there's nothing to export. Without the Google settings it says export isn't set up here, and offers nothing else.
    - Money that starts more than 10 years back (over 120 months) is explained, with its first month, and can't be exported (product owner, 2026-12-25).
    - Only `@/ui` components, logical start/end layout, he and en, from 360 px wide.
  - **Tests**:
    - E2E "011 AC-1.1 the export screen says what is exported, where, and what Homi can see".
    - E2E "011 AC-1.2 after agreeing on Google's page the screen shows the connected account" and "011 AC-1.3 after cancelling it shows Not connected".
    - E2E "011 AC-1.5 a house without money has nothing to export yet".
    - Production e2e "011 AC-6.7 with export off there is no settings row, and the export and Google addresses are not found".
    - Integration: another adult of the house never sees the first one's account.
  - **How to test manually** (preview link, phone size and laptop width):
    1. Money → Settings → "Export to Google Sheets": the text says what, where, and that Homi sees only its own files.
    2. "Connect Google Drive", then cancel on Google's screen: back with "Not connected".
    3. Connect again. Google's screen lists only your address and the files used with this app. Allow: "Connected as <your address>".
    4. As the house's other adult, open the same screen: "Not connected".
    5. Switch to English and back: every word follows.

- [x] T008 [US1] [US2] Export the money into a new spreadsheet, in src/modules/google/commands/export.ts
  - **Blocked by**: T004, T006
  - **Covers**: AC-1.4 (module part), AC-1.6 (module part), AC-1.7 (module part), AC-1.8 (module part), AC-2.1, AC-2.2, AC-2.8, AC-2.9
  - **Files**: src/modules/google/commands/export.ts (new), connect.ts, src/modules/google/errors.ts, index.ts, src/lib/db/transaction.ts (`withUserSnapshot`), tests/integration/google-export.test.ts (new)
  - **Acceptance criteria**:
    - `startExport` and `runExport` as in [contracts/google-module.md](contracts/google-module.md) and research R8: money read as the adult, one Google write, and no database transaction open while Google answers.
    - The spreadsheet's language is the adult's; a run older than 10 minutes counts as failed.
    - The money is read in one `repeatable read` transaction, so a month's rows and its totals are from the same moment (T001–T006's review).
    - More than 120 months from the house's first month to this one is refused as `too_many_months`, and nothing is exported (product owner, 2026-12-25; the usual cause is a mistyped year such as 0026). T007's screen explains it.
    - If anything fails after Google made the file, the file is moved to the trash and the run is `failed`. If access is lost, the connection ends and its token is emptied.
    - A second export leaves the first spreadsheet untouched, turns off "Keep it up to date" on it, and becomes the latest.
  - **Tests** (integration, reading the cells the fake received):
    - "011 AC-1.4 an export has a tab for every month from the first to the current, in order".
    - "011 AC-1.6 a second export makes a new spreadsheet and leaves the first".
    - "011 AC-1.7 a finished run is there when the adult comes back".
    - "011 AC-1.8 a failed export leaves no spreadsheet outside the trash".
    - "011 AC-2.1 …", "011 AC-2.2 every exported total equals Homi's to the agora, for every seeded month" (SC-001), "011 AC-2.8 …" and "011 AC-2.9 …" on the received cells.
    - Two starts at once: one runs, the other gets `already_running`. An adult removed during a run exports nothing.
    - 36 months go in one write, within SC-002's minute against the fake.
  - **How to test manually**: `npm run test:integration -- google-export`: passes. You'll see it on screen in T009.

- [x] T009 [US1] Put "Export now" on the screen, with its progress, result and link, in src/app/(app)/(shell)/money/export/ExportNow.tsx
  - **Blocked by**: T007, T008
  - **Covers**: AC-1.4, AC-1.6, AC-1.7, AC-1.8
  - **Files**: src/app/(app)/(shell)/money/export/ExportNow.tsx, actions.ts (new), page.tsx, messages/he.json, messages/en.json, tests/fakes/google-server.ts (one account's own behaviour), tests/e2e/export.spec.ts
  - **Acceptance criteria**:
    - `exportNowAction` answers at once and the work continues with Next.js `after`; the page's time limit allows it (300 seconds).
    - While a run is going the screen says it's working and checks every 3 seconds, stopping when it ends or the screen closes.
    - Then "Your spreadsheet is ready" with "Open in Google Sheets" (in a new tab), or a plain failure with "Try again". Lost access offers "Connect Google Drive" again.
  - **Tests** (e2e):
    - "011 AC-1.4 Export now ends with a link to the spreadsheet".
    - "011 AC-1.6 exporting again links to the new spreadsheet".
    - "011 AC-1.7 leaving during an export and coming back shows the result".
    - "011 AC-1.8 a failed export says so and can be tried again".
  - **How to test manually** (preview link, real Google): quickstart, scenario 1, steps 3–9. For the failure, locally with the fake set to fail (README): "Try again" appears and then works.

**Checkpoint (MVP)**: the money can leave Homi in a form anyone can read.

---

## Phase 4: User Stories 3 and 4 — Keep it up to date (P1), and when it can't be (P2)

**Goal**: the same spreadsheet matches Homi every morning, and the adult is told when it can't.

**Independent test**: quickstart, scenarios 2 and 3, locally with the fake Google.

- [x] T010 [P] [US4] Add the "Google Sheets export" notification type, in supabase/migrations/0041_sheets_export_notification.sql
  - **Blocked by**: T001
  - **Covers**: AC-4.4, AC-6.7 (setting part)
  - **Files**: supabase/migrations/0041_sheets_export_notification.sql (new), src/modules/notifications/rules/catalog.ts and src/modules/notifications/messages.ts (+ tests), messages/he.json, messages/en.json, the notification settings screen only if it doesn't follow the catalog, tests/integration/notifications-settings.test.ts, tests/e2e/notifications-settings.spec.ts, tests/e2e/production/export.spec.ts
  - **Acceptance criteria**: `sheets_export_failed` as in [data-model.md](data-model.md) (Notifications): one receiver, opens `/money/export`, no buttons, belongs to the `export` feature. Turned off, it isn't pushed but is still listed.
  - **Tests**:
    - Integration and e2e "011 AC-4.4 Google Sheets export can be turned off and still shows in the list".
    - Production e2e "011 AC-6.7 with export off there is no Google Sheets export setting".
    - pgTAP: the type is accepted.
  - **How to test manually** (preview link): Profile → Notifications lists "Google Sheets export"; turn it off, reload, and it's still off; turn it back on. Check it in Hebrew and English.

- [x] T011 [US3] Refresh kept spreadsheets every night, in src/modules/google/commands/refresh.ts and src/lib/jobs/googleSheetsRefresh.ts
  - **Blocked by**: T008, T010
  - **Covers**: AC-3.1 (module part), AC-3.2, AC-3.3, AC-3.4, AC-3.5 (module part), AC-3.6, AC-3.8, AC-6.7 (job part)
  - **Files**:
    - src/modules/google/commands/keep.ts, refresh.ts (new), runs.ts and read-money.ts (new: what the export and the refresh share, moved out of export.ts), src/modules/identity/queries/listLoginsForJobs.ts (new), (`replaceHomiTabs` is already in client/http.ts, since T005), src/modules/google/index.ts;
    - src/lib/jobs/googleSheetsRefresh.ts (new), src/lib/jobs/registry.ts, src/app/api/jobs/[job]/route.ts (time limit 60 → 300 seconds);
    - supabase/migrations/0042_sheets_refresh_job.sql (new);
    - scripts/google-next-night.ts (new, + test), package.json (`google:next-night`), README.md;
    - tests/integration/google-refresh.test.ts (new), google-world.ts (new: what the export's tests share), google-export.test.ts, jobs.test.ts.
  - **Acceptance criteria**:
    - `setKeepUpToDate` and `refreshDue` as in [contracts/google-module.md](contracts/google-module.md), and research R9: up to 20 a run, one try a night, no new refresh started after 200 seconds. One failing spreadsheet doesn't stop the others.
    - Money is read as the adult, never as the service role.
    - Homi's tabs are replaced in one all-or-nothing update, found by their marker; the adult's own tabs, the link, the file's name and its folder stay.
    - A refresh and an export of the same adult never run at once.
    - A kept copy whose house later gets money from over 10 years back (a mistyped year): the spreadsheet stays as it was, "Keep it up to date" stays on, and it counts as a failed night (product owner, 2026-12-25).
    - A failure is recorded on the run and the spreadsheet; what happens next is T012's.
    - Checked with real Google: a tab the adult duplicated from one of Homi's stays, and a formula in the adult's own tab that points at a month still works after a refresh.
    - `npm run google:next-night` works only on the local database and refuses any other.
  - **Tests** (integration, fixed clock):
    - "011 AC-3.1 turning it on keeps the latest spreadsheet".
    - "011 AC-3.2 a refresh rewrites every month in the same spreadsheet, adds the new month and updates About".
    - "011 AC-3.3 a refund, a correction, a deletion and a real bill in past months all show".
    - "011 AC-3.4 the adult's own tab stays, a renamed Homi tab is still found, and edits in Homi's tabs are replaced".
    - "011 AC-3.5 turned off, the spreadsheet isn't touched".
    - "011 AC-3.6 two adults each have their own refreshed spreadsheet".
    - "011 AC-3.8 the job refreshes once a night after 03:00 house time, even though it runs hourly".
    - "011 AC-6.7 in production with export off the job does nothing".
    - A write Google refuses leaves the old tabs whole.
  - **How to test manually**: `npm run test:integration -- google-refresh jobs`: passes. The switch on the screen comes in T013.

- [x] T012 [US4] Stop or retry a copy that can't be updated, and tell the adult, in src/modules/google/commands/refresh.ts
  - **Blocked by**: T010, T011
  - **Covers**: AC-4.1 (module part), AC-4.2 (module part), AC-4.3
  - **Files**: src/modules/google/commands/refresh.ts, keep.ts, export.ts, failures.ts (new), src/modules/google/notify.ts (new), tests/integration/google-failures.test.ts (new)
  - **Acceptance criteria**:
    - Every row of research R9's failure table, with `spreadsheets.failed_nights`, `spreadsheets.stopped_at` and `spreadsheets.last_result` set as data-model.md says; lost access also ends the connection and empties its token.
    - The notification is saved in the same transaction as the failure, once per spreadsheet and failure (data-model.md, dedupe key).
    - A success clears the count. Turning "Keep it up to date" back on, or exporting again, withdraws a waiting notification.
    - A full Drive counts as a failed night (spec, edge cases), and so does a refresh that was cut off midway, that same night.
    - "Export now" that finds the access lost stops a kept copy and tells the adult too.
  - **Tests** (integration):
    - "011 AC-4.1 a deleted or trashed spreadsheet stops the copy and tells the adult once".
    - "011 AC-4.2 withdrawn access stops the copy, forgets the token and tells the adult once".
    - "011 AC-4.3 two failed nights say nothing, the third tells the adult once, and it stays on" (with the hourly job run several times each night).
    - Nobody else in the house is told.
  - **How to test manually**: `npm run test:integration -- google-failures`: passes. T013 has the steps on screen.

- [x] T013 [US3] [US4] Put "Keep it up to date", the last update and what went wrong on the screen, in src/app/(app)/(shell)/money/export/KeepUpToDate.tsx
  - **Blocked by**: T009, T012
  - **Covers**: AC-3.1, AC-3.5, AC-3.7, AC-3.9, AC-4.1, AC-4.2
  - **Files**: src/app/(app)/(shell)/money/export/KeepUpToDate.tsx (new), ExportNow.tsx, page.tsx, actions.ts, messages/he.json, messages/en.json, tests/e2e/export.spec.ts, tests/e2e/notifications-browser.ts
  - **Acceptance criteria**:
    - The switch shows once there's a spreadsheet, and says it's refreshed every night.
    - The screen shows when it was last updated (house time) and whether that worked, including a temporary failure that will be tried again.
    - A stopped copy is explained: a missing spreadsheet offers "Export now"; lost access offers "Connect Google Drive".
  - **Tests** (e2e):
    - "011 AC-3.1 turning on Keep it up to date says it is refreshed every night", "011 AC-3.5 turning it off keeps the link".
    - "011 AC-3.7 the screen shows the link, the last update and whether it worked".
    - Integration and e2e "011 AC-3.9 a new export takes Keep it up to date over" (decided by the product owner in this task's pull request; in src/modules/google/commands/export.ts).
    - "011 AC-4.1 the notification opens the screen, which explains and offers Export now".
    - "011 AC-4.2 after access is withdrawn the screen offers Connect Google Drive".
  - **How to test manually** (locally, with `npm run fake:google` and `npm run dev`; the nightly job can't use a pull request's code on a preview):
    1. Connect, export and turn on "Keep it up to date".
    2. Add an expense and a refund in Homi. Run `npm run google:next-night`, then `npm run job -- google-sheets-refresh`. Reload the spreadsheet: both show, and the update time changed.
    3. Trash the spreadsheet on the fake's page and repeat the two commands: one notification, which opens the screen; it explains and offers "Export now".
    4. Export and turn it on again. Set the fake to "busy" and repeat the two commands three times: a notification only after the third, and the switch stays on.
    5. On the preview link: the switch turns on and off, in Hebrew and English.

**Checkpoint**: the copy keeps itself current, and never stops quietly.

---

## Phase 5: User Story 6 — Forgetting access (P1), and User Story 5 — Export before deleting the house (P3)

**Goal**: Homi forgets someone's Drive the moment it should, and deleting a house offers an export first.

**Independent test**: quickstart, scenario 4.

- [x] T014 [US6] Forget Drive access on disconnecting, leaving and removal, in src/modules/google/commands/release.ts
  - **Blocked by**: T013
  - **Covers**: AC-6.3, AC-6.5
  - **Files**: src/modules/google/commands/disconnect.ts, release.ts (new), export.ts, refresh.ts and client/ (look again right before writing), src/modules/google/index.ts, src/app/(app)/(shell)/money/export/actions.ts, ExportPanel.tsx, DisconnectDrive.tsx (new), src/app/(app)/(shell)/members/actions.ts, src/app/(app)/(shell)/profile/actions.ts, src/app/removal-callers.test.ts, messages/he.json, messages/en.json, tests/integration/google-release.test.ts (new), tests/e2e/export.spec.ts
  - **Acceptance criteria**:
    - `disconnectDrive` and `releaseMember` as in [contracts/google-module.md](contracts/google-module.md). `releaseMember` runs in the same transaction as the leave or removal: both happen or neither.
    - Releasing happens whether or not `export` is on, so nothing is left behind.
    - A refresh or export already going writes nothing more to Google that starts after the release, but for moving a spreadsheet it had just made to the trash.
    - **Google isn't asked to revoke anything** (research R4).
    - "Disconnect Google Drive" asks first, and says the spreadsheets stay.
  - **Tests**:
    - Integration "011 AC-6.3 leaving or being removed ends the connection, empties the token and stops the copy".
    - Integration and e2e "011 AC-6.5 disconnecting turns off Keep it up to date, forgets the access and leaves the spreadsheets".
    - removal-callers.test.ts: "011 AC-6.3 every caller of removeMember and leaveHouse releases the member's Google access first".
    - If the removal fails, the connection is still there. The fake received no revoke call.
  - **How to test manually** (preview link):
    1. As adult 1, disconnect: it asks first, then shows "Not connected". Your spreadsheets are still in Drive.
    2. Connect as adult 2, then remove adult 2 as an admin. Adult 2 has no house and no export screen; adult 1's Members screen works as before.
    3. Put adult 2 back with an invite.

- [x] T015 [P] [US5] Offer an export on the delete-house screen, and skip deleted houses, in src/app/(app)/(shell)/settings/house/page.tsx
  - **Blocked by**: T011
  - **Covers**: AC-5.1, AC-5.2
  - **Files**: src/app/(app)/(shell)/settings/house/page.tsx, src/app/(app)/(shell)/money/release-gate.test.ts, messages/he.json, messages/en.json, tests/e2e/delete-house.spec.ts, tests/e2e/production/export.spec.ts, tests/integration/google-refresh.test.ts
  - **Acceptance criteria**:
    - "Export the money to Google Sheets first" shows before the typed confirmation, only when the house has money and `export` and `finance` are released. It doesn't block deleting.
    - The job skips a deleted house, and carries on if the house is restored (research R11).
  - **Tests**:
    - E2E "011 AC-5.1 deleting a house with money offers an export first and doesn't require it".
    - Integration "011 AC-5.2 a deleted house's spreadsheets aren't refreshed, and are again after a restore".
    - A house without money gets no offer; production e2e "011 AC-6.7 with export off the delete screen has no offer".
  - **How to test manually** (preview link): as an admin, House settings → Delete house: the offer is above the confirmation and opens the export screen. Go back **without deleting**: the house is still there.

- [x] T016 [US6] Erase a person's Google records, and describe the export on the privacy page, in supabase/migrations/0043_google_erase_member.sql
  - **Blocked by**: T012
  - **Covers**: AC-6.4, AC-6.8
  - **Files**: supabase/migrations/0043_google_erase_member.sql (new), supabase/tests/google.test.sql, src/modules/google/commands/erase.ts (new), src/modules/google/index.ts, src/app/(public)/privacy/page.tsx, messages/he.json, messages/en.json, docs/runbooks/account-erasure.md, tests/integration/google-erase.test.ts (new), tests/e2e/public-pages.spec.ts
  - **Acceptance criteria**:
    - `google.erase_member` as in [data-model.md](data-model.md) (Erasure): service role only; other people's rows are untouched.
    - The privacy page says what docs/product/privacy.md says: only files Homi creates, what the spreadsheet holds, and how to stop.
    - The runbook gets "What google already does (spec 011)", including that the spreadsheets stay in the person's Drive.
  - **Tests**:
    - pgTAP and integration "011 AC-6.4 erasing a person removes their connections, tokens, spreadsheets' records, runs and audit entries, and nobody else's".
    - E2E "011 AC-6.8 the privacy page says what Drive access allows, what is exported and how to stop it".
  - **How to test manually** (preview link): open the privacy page in Hebrew and English: it says the three things above, in plain words. Read the runbook's new section.

---

## Phase 6: Polish and cross-cutting

- [x] T017 [US6] Sweep access, secrecy and the switch across the whole export, and update the docs, in tests/integration/google-access.test.ts
  - **Blocked by**: T014, T015, T016
  - **Covers**: AC-6.1, AC-6.6, AC-6.7
  - **Files**: tests/integration/google-access.test.ts (new), tests/e2e/export.spec.ts, tests/e2e/notifications-browser.ts, tests/e2e/production/export.spec.ts, README.md, docs/architecture/architecture.md and docs/architecture/data-model.md (where what was built differs from the plan)
  - **Acceptance criteria**:
    - Every function the module exports, and every page, address and action, is tried as an outsider, a member of another house, a removed member and a login without a house. A kid has no login, so kid profiles are tried at the database.
    - The decrypted token, its ciphertext, Google's code and the client secret are searched for in pages, action answers, the server log, notifications and the audit log after a full run (SC-005).
    - One production-mode test covers every item of AC-6.7.
  - **Tests**:
    - Integration and e2e "011 AC-6.1 nobody outside the house's adults can open, start or refresh an export".
    - "011 AC-6.6 the stored access appears in no page, answer, log or audit entry, and no other member can use it".
    - Production e2e "011 AC-6.7 with export off there is no trace of it, and no refresh runs".
  - **How to test manually** (preview link):
    1. As House B, open `/money/export`: House B's own screen, with nothing of House A's.
    2. Open House A's spreadsheet link in a browser signed in to another Google account: Google says you need access.
    3. `npm run test:e2e -- production`: passes.

---

## Phase 7: Release

- [x] T018 Release the export: run the quickstart and write specs/011-sheets-export/release-notes.md
  - **Blocked by**: T017, and the owner's production settings in Vercel (T005's runbook part)
  - **Covers**: none. This task checks SC-001–SC-006 with real Google.
  - **Files**: specs/011-sheets-export/release-notes.md (new), quickstart.md, tasks.md
  - **Acceptance criteria**:
    - `npm run check:ac` reports all 41 criteria covered (AC-3.9 was added in T013).
    - The notes say what's new, what to turn on (`export`), the three production settings to check first, and which Google account not to test with. They also say that removing Homi in a Google account can stop the backup if that account holds it.
  - **Tests**: none new; the full suite passes.
  - **How to test manually**:
    1. Run [quickstart.md](quickstart.md), scenarios 1, 3 and 4, on the preview link, in Hebrew and English, at phone size and laptop width.
    2. Scenario 2 needs a night: on the fixed test address, turn on "Keep it up to date" in the evening. The next morning the spreadsheet has the day's changes.
    3. Read the release notes.
    4. After merging (no checkbox): turn on `export` in production, connect and export there, and look again the next morning. Check that the nightly backup still ran.

---

## Dependencies and execution order

| Task | Blocked by |
| --- | --- |
| T001 tables, switch | — |
| T002 module skeleton, rules | — |
| T003 finance's read (US2) | — |
| T004 the layout (US2) | T002, T003 |
| T005 settings, Google client, fake, guide | T002 |
| T006 Google's round trip (US1) | T001, T005 |
| T007 export screen (US1) | T006 (merged, for real Google) |
| T008 the export (US1, US2) | T004, T006 |
| T009 "Export now" (US1) | T007, T008 |
| T010 notification type (US4) | T001 |
| T011 nightly refresh (US3) | T008, T010 |
| T012 failures (US4) | T010, T011 |
| T013 "Keep it up to date" on screen (US3, US4) | T009, T012 |
| T014 disconnect, leave, removal (US6) | T013 |
| T015 delete-house offer (US5) | T011 |
| T016 erasure, privacy page (US6) | T012 |
| T017 access sweep | T014, T015, T016 |
| T018 release | T017 |

- **Migrations:** T001 is 0040, T010 0041, T011 0042, T016 0043. If another migration merges first, take the next free numbers.
- The type (T010) comes before the job (T011), so the numbers merge in order and the job never needs a type that isn't there.

## Parallel opportunities

- **Any time:** T001, T002 and T003 touch different files and need nothing.
- **After T002:** T004 (with T003) and T005.
- **After T006:** the screen (T007) and the export itself (T008).
- **After T012:** T013, T015 and T016.

## Implementation strategy

- **MVP (US1 + US2):** T001–T009. Money can be exported once, and matches Homi.
- **Then the nightly copy and its failures (US3, US4):** T010–T013.
- **Then forgetting access, deleting a house and erasure (US5, US6), the sweep and the release:** T014–T018.
- Nothing is visible in production until you turn on `export`, so every merge is safe.
- **Batches:** a natural split is T001–T006 (nothing needed from you), T007–T009 (after your Google setup), T010–T013, T014–T017; T018 goes alone.
