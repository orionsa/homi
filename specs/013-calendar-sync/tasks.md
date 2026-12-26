---
description: "Tasks for spec 013 — Google Calendar sync"
---

# Tasks: Google Calendar sync

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/routes.md](contracts/routes.md), [contracts/calendar-entry.md](contracts/calendar-entry.md), [contracts/google-module.md](contracts/google-module.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution IV).
- Every acceptance criterion appears in the name of at least one automated test, with the spec number first: `"013 AC-3.4 a reassigned appointment leaves the earlier calendar"` (decision #54).
- `npm run check:ac` requires a criterion's test once a ticked task lists it under **Covers**, and every criterion once all tasks are ticked.
- No manual-only exceptions, and nothing needs a real phone.
- Automated tests never call Google: they use the fake Google (research R14). Real Google is the owner's check.

**Organization**: one task = one pull request on branch `013-calendar-sync/<task-id>` into `main`, or a batch of consecutive tasks when the product owner calls `/batch-tasks`. Tasks follow the plan's build order. User Story 6 is built into every task and checked across everything in T014.

**"(… part)" in Covers**: the task builds and tests that part of the criterion; another task does the rest. The test it adds already carries the criterion's id.

**Release switch** (`calendar`, which needs `tasks`):
- The screen, its action and `/google/connect?for=calendar` check both switches. The Profile card and the notification setting show only when both are on.
- In production nothing is synced while either is off. **Removing a calendar and forgetting its access work either way** (research R9, R12).
- Locally and on previews every switch is on.

**In every task with a screen**: only `@/ui` components, all text in he and en, logical start/end layout, 320 px to a computer, and both of spec 012's looks.

**Working beside spec 012's clean-up**: its T016 also has a migration, so it and this spec's T001, T008, T010 and T013 can't be open at the same time. Whichever comes second takes the next free number.

**Owner first**:
- **Done already:** the Google Calendar API is on and its permission is saved in Google Cloud (2026-12-26). No new setting in Vercel.
- **T001–T006 need nothing from you before they're built.**
- **T007 was to wait for T006's check with real Google.** On 2026-12-26 you chose to go on with the three answers assumed (research R14) and to do every manual check at the end: [checks-at-the-end.md](checks-at-the-end.md).
- **Use a Google account other than the one that holds the nightly backup.** One of the later checks removes Homi's access, which stops the backup too.

**How to read a task**: the checklist line says what and where. The indented block says what must be merged first (**Blocked by**), which acceptance criteria it covers, the files, its own acceptance criteria, its tests, and the steps you run before ticking the pull request's checklist. `(shell)/` stands for `src/app/(app)/(shell)/`.

---

## Phase 1: Setup

No setup task. The plan (PR #169) and this list are the setup. No new package (plan, Technical Context).

---

## Phase 2: Foundational (tables, rules, what belongs in the calendar, Google)

**Purpose**: everything the connection and the sync stand on. Nothing visible in production.

**Independent test**: `npm run test:db && npm run test:unit && npm run test:integration` pass, including the new `013 AC-…` tests.

- [x] T001 Add the three calendar tables, their rules and functions, and the `calendar` switch, in supabase/migrations/0045_google_calendar.sql
  - **Blocked by**: none
  - **Covers**: AC-6.2 (database part), AC-6.6 (database part), AC-6.7 (database part)
  - **Files**:
    - supabase/migrations/0045_google_calendar.sql, supabase/tests/google_calendar.test.sql (new);
    - src/lib/db/types.ts (regenerated with `npm run db:types`);
    - src/lib/release-switches.ts (`FEATURES` gains `"calendar"`), tests/integration/release.test.ts;
    - supabase/tests/conventions.test.sql (the new token table's own audit trigger is the second named exception);
    - tests/integration/isolation.test.ts, tests/integration/fixtures.ts, tests/e2e/fixtures.ts (the three tables, and their clean-up).
  - **Acceptance criteria**:
    - The three tables, each through `platform.enable_household_table`, with the field rules, unique indexes and states in [data-model.md](data-model.md):
      - `calendar_connections.member_id`, `calendar_connections.google_email`, `calendar_connections.connected_at`, `calendar_connections.syncs_from`, `calendar_connections.calendar_id`, `calendar_connections.last_synced_at`, `calendar_connections.synced_fingerprint`, `calendar_connections.failing_since`, `calendar_connections.told_at`, `calendar_connections.last_error`, `calendar_connections.claimed_until`, `calendar_connections.ended_at`, `calendar_connections.ended_reason`, `calendar_connections.removal`, `calendar_connections.removal_until`, `calendar_connections.erase_when_removed`;
      - `calendar_tokens.connection_id`, `calendar_tokens.secret`, `calendar_tokens.cleared_at`;
      - `calendar_entries.member_id`, `calendar_entries.connection_id`, `calendar_entries.source_type`, `calendar_entries.source_id`, `calendar_entries.google_event_id`, `calendar_entries.last_day`, `calendar_entries.sent_hash`.
    - Connections and entries are readable only by their own member, and written by no signed-in role directly. `calendar_tokens` has no grants to `authenticated` or `anon`.
    - `google.is_own_row` covers the two readable tables; the token table's history is shown to nobody and holds `[secret]`. `google.write_token_audit` takes the table's name from its trigger, and still works for `drive_tokens`.
    - `google.calendar_connection_for` (which connection a new token is encrypted for), `google.connect_calendar`, `google.disconnect_calendar`, the changed `google.release_member` and `google.release_house`, each with its own caller check (data-model.md, "Functions in the database"). Two connects of one member at the same moment wait for each other.
    - Ending a connection marks its calendar's removal `pending` for 24 hours when one was made or is being made, and otherwise empties the token at once (research R9).
    - `platform.release_switches` row `calendar`, off.
    - The export's rows and functions behave as before.
  - **Tests**:
    - pgTAP: each check, composite key and unique index refuses a bad row; an ended connection and a removed entry free their index.
    - pgTAP "013 AC-6.7 the signed-in role can't read the calendar's token table, and the audit log holds [secret]".
    - pgTAP "013 AC-6.2 leaving, being removed or the house being deleted ends the calendar connection, for the right callers only".
    - pgTAP: an adult can't read another adult's connection or entries in the same house; a kid can't connect; no hard delete. Connecting again with the same account keeps the calendar; with another account it ends the first one as `replaced`.
    - Integration "013 AC-6.6 a member of House A can't read or change House B's calendar connections or entries".
    - supabase/tests/google.test.sql passes unchanged.
  - **How to test manually**: `npm run db:reset && npm run test:db`: passes. In local Supabase Studio, `google` has the three new tables and the switch `calendar` is off.

- [x] T002 [P] Add the pure rules: an entry's fields, the difference to send, and what a failure means, in src/modules/google/rules/calendar-entry.ts
  - **Blocked by**: none
  - **Covers**: AC-2.1 (rule part), AC-2.2 (rule part), AC-2.3 (rule part), AC-2.4 (rule part), AC-2.5 (rule part), AC-5.3 (rule part), AC-6.7 (encryption part)
  - **Files**: src/modules/google/rules/calendar-entry.ts, calendar-diff.ts, calendar-failure.ts (new, + tests), rules/state.ts, rules/token-crypto.ts (+ tests), src/app/google/connect/route.ts and src/modules/google/commands/ (only where they call the two changed rules)
  - **Acceptance criteria**:
    - `calendar-entry.ts` gives exactly the fields of [contracts/calendar-entry.md](contracts/calendar-entry.md), and a hash of them with when the thing was last saved. The link's address isn't part of the hash.
    - `calendar-diff.ts`: what should be there and what was sent → add, update, remove. An entry whose answer never came (`sent_hash` null) is sent again with the same id.
    - `calendar-failure.ts`: research R7's table, with the time passed in; it tells once after 24 hours from the first failure in a row.
    - `signState` and `readState` say what the visit is for, `drive` or `calendar`. A `state` without it is the export's.
    - `seal` and `open` take the kind of token. Export tokens already stored still open.
  - **Tests** (unit):
    - "013 AC-2.1 an entry holds only the title, times, location and a link".
    - "013 AC-2.2 the entry has the same start and end in the house's time zone, also across a clock change" (Israel and New York).
    - "013 AC-2.3 an appointment or event with no end lasts 1 hour".
    - "013 AC-2.4 an all-day entry covers its first and last day".
    - "013 AC-2.5 an entry has no reminder and no guests".
    - "013 AC-5.3 a busy Google is retried, and the adult is told once after 24 hours".
    - "013 AC-6.7 a calendar's token opens only as a calendar's, for its own connection and member".
    - The difference: nothing changed gives no work; the same thing twice never gives two entries.
  - **How to test manually**: `npm run test:unit -- src/modules/google`: passes. Nothing visible changes.

- [x] T003 [P] [US3] Add the two reads of what belongs in an adult's calendar, in src/modules/tasks/queries/personal-calendar.ts
  - **Blocked by**: none
  - **Covers**: AC-1.4 (list part), AC-3.1 (list part), AC-3.2 (list part), AC-3.4 (list part), AC-3.5 (list part), AC-3.6 (list part), AC-3.7 (list part), AC-3.8 (list part)
  - **Files**: src/modules/tasks/queries/personal-calendar.ts (new), src/modules/tasks/index.ts, src/modules/tasks/schemas.ts, tests/integration/tasks-personal-calendar.test.ts (new), tests/integration/tasks-access.test.ts
  - **Acceptance criteria**:
    - `listForPersonalCalendar` and `personalCalendarFingerprint` as in [data-model.md](data-model.md) ("Reads in tasks") and research R3, under the caller's own row level security, for the caller only.
    - A done appointment counts only if it was accepted before. To-dos never count, renewal tasks included.
    - The fingerprint is one short value worked out in the database; nothing else is read for it.
    - `tasks` doesn't mention Google.
  - **Tests** (integration):
    - "013 AC-1.4 the list holds what ends today or later in house time, and an event still going on".
    - "013 AC-3.1 …self-assigned, taken from the pool or accepted", "013 AC-3.2 …waiting or declined isn't in it", "013 AC-3.4 …reassigned, returned, cancelled, deleted or turned into a to-do isn't in it", "013 AC-3.5 …done stays".
    - "013 AC-3.6 …an event for its participants only".
    - "013 AC-3.7 …each occurrence the adult owns, and with rotation only their own turns", "013 AC-3.8 …just this one, and from now on".
    - An appointment moved to a past date stays when it's in `keep`.
    - The two agree: every change above that changes the list changes the fingerprint, and one that changes nothing leaves it.
    - A kid, an outsider, a removed member and a member of a deleted house get nothing (tasks-access.test.ts).
  - **How to test manually**: `npm run db:reset && npm run test:integration -- tasks-personal-calendar`: passes. The app looks as before.

- [x] T004 Add the six calendar calls, the fake Google's calendars and the setup guide's part, in src/modules/google/client/http.ts and tests/fakes/google-server.ts
  - **Blocked by**: T002
  - **Covers**: AC-6.4 (request part), AC-6.7 (log part)
  - **Files**:
    - src/modules/google/client/google-client.ts, http.ts, settings.ts, consent.ts (+ tests), src/app/google/callback/route.ts (`filesAllowed` becomes `allowed`);
    - tests/fakes/google-server.ts, scripts/fake-google.ts, tests/integration/google-client.test.ts, tests/integration/google-connect.test.ts;
    - docs/runbooks/accounts-setup.md (part 9: the calendar's API and permission), README.md.
  - **Acceptance criteria**:
    - The six calls as in [contracts/google-module.md](contracts/google-module.md), with the existing client's time limit, checks on every answer and error sorting. Every write to an entry says `sendUpdates=none`.
    - Making a calendar is repeated only after 429 or 503 (research R5).
    - A 403 is `access_lost` only when it says the permission is missing.
    - `consentAddress` takes `drive` or `calendar`. For the calendar it asks for exactly `calendar.app.created openid email`, without `include_granted_scopes`.
    - The fake does everything research R14 lists, "do the work and lose the answer" included. Its page shows each calendar's entries, with buttons to change or delete an entry, delete a calendar and withdraw access.
    - There's still no revoke call (research R2).
  - **Tests**:
    - Integration: each call against the fake; already there, missing and already gone; each failure's kind; retries and the time limit.
    - Unit "013 AC-6.4 Google is asked only for calendars Homi makes and the account's address".
    - Integration "013 AC-6.7 no calendar token or Google message reaches the log".
    - The export's own tests pass; only the renamed field changes in them.
  - **How to test manually**:
    1. `npm run fake:google`, then open its page: it starts and shows the calendars part, empty.
    2. Read the new lines in part 9 of docs/runbooks/accounts-setup.md: they match what you did in Google Cloud on 2026-12-26.

**Checkpoint**: tables, rules, the list and Google's calls are ready; no screens yet.

---

## Phase 3: User Story 1 — Connect, and see what's coming (Priority: P1) 🎯 MVP, with User Story 2 — What an entry looks like (Priority: P1)

**Goal**: an adult connects Google Calendar, and their appointments and events are in a "Homi" calendar, each with the right title, time, place and link.

**Independent test**: quickstart, scenarios 1 and 2.

- [x] T005 [US1] Connect Google Calendar on the server, through the export's round trip, in src/modules/google/commands/calendar/connect.ts
  - **Blocked by**: T001, T004
  - **Covers**: AC-1.2 (server part), AC-1.3 (server part), AC-6.4, AC-6.5 (connecting part)
  - **Files**: src/modules/google/commands/calendar/connect.ts (new), src/modules/google/index.ts, src/app/google/connect/route.ts, callback/route.ts, round-trip.ts, tests/integration/google-calendar-connect.test.ts (new), tests/integration/google-connect.test.ts, tests/integration/google-access.test.ts (the sweep), src/modules/google/{schemas,errors}.ts and rules/state.ts (`purposeOf`: where someone returns to when they took too long)
  - **Acceptance criteria**:
    - Both addresses as in [contracts/routes.md](contracts/routes.md) ("Google's round trip"), each visit checked against its own switches. Without `for`, the export is unchanged.
    - Cancelling, refusing or leaving out the calendar permission saves nothing, and returns to `/profile/google-calendar`.
    - Connecting again: the same account keeps its calendar and gets the new token; another account ends the first connection as `replaced` (research R2). The removal itself is T011's.
    - Neither connection's token or row changes when the other one is connected.
    - The first sync isn't started yet; T007 adds it.
  - **Tests** (integration):
    - "013 AC-1.2 agreeing saves one connection with the account's address and an encrypted token".
    - "013 AC-1.3 cancelling, or leaving out the calendar permission, saves nothing".
    - "013 AC-6.4 connecting asks for the calendar permission only, never the Drive one or the other calendars".
    - "013 AC-6.5 connecting the calendar leaves the Google Sheets connection as it was, and the other way round".
    - Two connects at once give one connection. A `state` for the export can't finish a calendar visit, or the reverse. A kid, someone without a house and a signed-out caller are refused.
  - **How to test manually**: `npm run test:integration -- google`: passes. The screen that uses this comes in T006.

- [x] T006 [US1] Add the Google Calendar screen with connecting, its card in Profile, and the check with real Google, in src/app/(app)/(shell)/profile/google-calendar/page.tsx
  - **Blocked by**: T005
  - **Covers**: AC-1.1, AC-1.2 (screen part), AC-1.3, AC-6.8 (pages part)
  - **Files**:
    - (shell)/profile/google-calendar/page.tsx, CalendarPanel.tsx (new), (shell)/profile/page.tsx (the card);
    - src/modules/google/queries/calendar-screen.ts (new), src/modules/google/index.ts;
    - messages/he.json, messages/en.json (`googleCalendar.*`);
    - scripts/check-google-calendar.ts (new, + test), package.json (`google:check-calendar`), README.md;
    - tests/e2e/google-calendar.spec.ts, tests/e2e/production/google-calendar.spec.ts, tests/integration/google-calendar-screen.test.ts (new);
    - (shell)/profile/release-gate.test.ts (new: the page and the card ask for both switches), tests/e2e/look/addresses.ts (the new page, in both looks), tests/fakes/google-server.ts (two looks only the check makes), tests/integration/google-access.test.ts (the sweep), docs/architecture/architecture.md.
  - **Acceptance criteria**:
    - `getCalendarScreen` never returns a token. The screen has the "Not connected" state and the connected account; the other states come in T009, T010 and T011.
    - Without the Google settings the screen says it isn't set up here, and offers nothing else.
    - Kids and people without a house don't reach it. The card shows only for adults, with both switches on.
    - `npm run google:check-calendar` runs on the owner's computer, on the local database only, with real Google (accounts-setup.md, 9.7) and an adult who connected both Google Sheets and Google Calendar locally. It makes a calendar called "Homi check", never touches another one, and asks the owner to delete things by hand where the question needs it. It prints one plain answer to each of research R14's three questions and no token, address or id:
      1. does an update bring back an entry deleted by hand?
      2. what does looking at a deleted calendar answer?
      3. after the calendar's access is no longer used and its calendar is removed, does the Sheets connection still work?
  - **Tests**:
    - E2E "013 AC-1.1 the screen says what will appear, where, that Homi can't see other calendars, and that changes are made in Homi".
    - E2E "013 AC-1.2 after agreeing on Google's page the screen shows the connected account" and "013 AC-1.3 after cancelling it shows Not connected, and connecting can be tried again".
    - Production e2e "013 AC-6.8 with calendar off there is no Google Calendar in Profile, and its addresses are not found".
    - Integration: another adult of the house never sees the first one's account.
    - The script's test runs it against the fake, and it refuses any database but the local one.
  - **How to test manually**:
    1. On the preview link, at phone size and laptop width: Profile → "Google Calendar" says what will appear, where, that Homi can't see your other calendars, and that changes are made in Homi.
    2. "Connect Google Calendar", then cancel on Google's screen: back with "Not connected".
    3. Connect again. Google asks only about calendars Homi makes, and your address. Allow: your account shows. (No calendar appears in Google yet; that's T007.)
    4. As the house's other adult, open the same screen: "Not connected".
    5. Switch to English and back: every word follows.
    6. On your computer, set up real Google as in accounts-setup.md, 9.7. Connect both Google Sheets and Google Calendar, run `npm run google:check-calendar` and follow it. Send Claude its three answers.
  - **Before T007 starts**: the three answers are written in research R14, and R5 or R7 is changed if Google behaves differently.

- [x] T007 [US1] [US2] [US3] [US4] Make the "Homi" calendar and send the difference to it, in src/modules/google/commands/calendar/sync.ts
  - **Blocked by**: T003, T006. The owner's three answers from T006's check are assumed for now (research R14)
  - **Covers**: AC-1.2 (calendar part), AC-1.4, AC-2.1, AC-2.2, AC-2.3, AC-2.4, AC-2.5, AC-3.3, AC-4.1, AC-4.2, AC-4.3, AC-4.4, AC-5.4
  - **Files**: src/modules/google/commands/calendar/sync.ts, store.ts (new: claims, entries and the connection's state), src/modules/google/index.ts, src/lib/calendar/sync-after.ts (new: starting one house's sync after the answer), src/app/google/callback/route.ts (starts the first sync), src/modules/google/client/http.ts and google-client.ts (deleting an entry says when it was gone already), tests/integration/google-calendar-sync.test.ts, google-calendar-connect.test.ts, google-client.test.ts, google-calendar-world.ts (new: what this spec's tests share)
  - **Acceptance criteria**:
    - `syncCalendars` as in [contracts/google-module.md](contracts/google-module.md) and research R3–R5, for one house or for all: compare the fingerprint first, and stop there when it's equal.
    - It finds connections as the system, and reads appointments and events **as each adult**, never as the service role.
    - One sync at a time per adult, by a 5-minute claim. After releasing it, the fingerprint is compared once more, so no change falls between two runs.
    - An entry's id is saved before Google is called. No database transaction is open while Google answers. Right before each write, it looks again whether the connection is still active.
    - A run after a change starts no new Google call after 60 seconds, a run for all after 200 and with at most 20 adults, the longest-waiting first. The next run takes the rest.
    - A failure is recorded (`calendar_connections.failing_since`, `calendar_connections.last_error`) and tried again; one adult's failure doesn't stop the others. Ending the connection and telling the adult is T010's.
    - Nothing is read from Google into Homi's appointments or events.
  - **Tests** (integration, reading what the fake received):
    - "013 AC-1.2 the first sync makes one calendar named Homi", also with two syncs at once.
    - "013 AC-1.4 the first sync adds everything from today on, and nothing earlier".
    - "013 AC-2.1 …", "013 AC-2.2 …", "013 AC-2.3 …and Homi's appointment still has no end", "013 AC-2.4 …", "013 AC-2.5 …" on the received entries.
    - "013 AC-3.3 a changed title, time or location changes the same entry".
    - "013 AC-4.1 a change or deletion in Google changes nothing in Homi or in another calendar".
    - "013 AC-4.2 the next change in Homi puts Homi's title, time and location back".
    - "013 AC-4.3 the next change in Homi brings a deleted entry back, once" (also when Google refuses to restore it).
    - "013 AC-4.4 the adult's own entry is left as it is".
    - "013 AC-5.4 several changes while Google was away become one entry with the latest state".
    - An answer lost after Google did the work makes no second entry. Nothing changed means no call to Google. Someone who disconnects midway gets nothing more written.
    - 100 entries go within a minute against the fake (plan, Performance Goals).
  - **How to test manually** (preview link, real Google):
    1. As an adult who isn't connected yet (in T006 that was the house's other adult; disconnecting comes in T011), connect with an accepted appointment next week, one from last week, and an event under way.
    2. In Google Calendar there's one "Homi" calendar, with next week's appointment and the event, and without last week's.
    3. Run [quickstart.md](quickstart.md), scenario 2, steps 1–3.

- [x] T008 [US3] Sync after every change in Homi, and every 5 minutes, in src/lib/calendar/sync-after.ts and supabase/migrations/0046_calendar_sync_job.sql
  - **Blocked by**: T007
  - **Covers**: AC-3.1, AC-3.2, AC-3.4, AC-3.5, AC-3.6, AC-3.7, AC-3.8, AC-3.9, AC-5.3 (saving part), AC-6.8 (job part)
  - **Files**:
    - src/lib/calendar/sync-after.ts, (shell)/tasks/tasks-server.ts, (shell)/tasks/actions.ts, (shell)/events/actions.ts, (shell)/notifications/actions.ts, src/app/api/notifications/[id]/action/route.ts (+ route.test.ts);
    - src/lib/jobs/googleCalendarSync.ts (new), src/lib/jobs/registry.ts, supabase/migrations/0046_calendar_sync_job.sql (new), tests/integration/jobs.test.ts;
    - src/lib/calendar/released.ts (new: the two switches, for the changes and the job);
    - src/app/calendar-sync-callers.test.ts, tests/integration/google-calendar-changes.test.ts, google-calendar-random.test.ts (new), fixtures.ts and google-refresh.test.ts (setting the switches in a test is shared).
  - **Acceptance criteria**:
    - `syncHouseCalendarsAfterResponse` is called after every tasks and events action that can change an entry, and after a notification button that worked, in the app and on the phone ([contracts/routes.md](contracts/routes.md), "After a change"). It works after the answer, does nothing without the Google settings, and never throws into the action.
    - The job `google-calendar-sync` every 5 minutes, in its own transactions. It sends what was missed and the occurrences the daily job made. In production it syncs nothing while `calendar` or `tasks` is off.
    - Undo, restore, series edits and rotation have no code of their own here (research R3).
  - **Tests**:
    - Integration, through the module's real commands, with two connected adults: "013 AC-3.1 …", "013 AC-3.2 …", "013 AC-3.4 …", "013 AC-3.5 …", "013 AC-3.6 …", "013 AC-3.7 …new occurrences are added as Homi makes them", "013 AC-3.8 …exactly the occurrences that changed", "013 AC-3.9 an undone or restored appointment is back, once".
    - Integration, SC-003: long random sequences (research R14), with a printed seed so a failure can be repeated. After each, both calendars hold exactly what `listForPersonalCalendar` says, once each.
    - "013 AC-5.3 saving works at once while Google is slow, busy or away", and no Google call happens before the action has answered (SC-004).
    - Unit: every tasks and events action that changes something calls the sync, so a new one can't forget it (as src/app/removal-callers.test.ts does).
    - "013 AC-6.8 in production with calendar off the job and the changes sync nothing".
  - **How to test manually** (preview link, real Google, both adults connected): [quickstart.md](quickstart.md), scenario 3, steps 1–7, then scenario 4, steps 1–2. Each change arrives within a minute. (The 5-minute job runs the code in `main`, so on a preview only the sync after a change is tested.)

- [x] T009 [US1] [US2] Show the first sync, the last update and trouble reaching Google on the screen, in src/app/(app)/(shell)/profile/google-calendar/CalendarPanel.tsx
  - **Blocked by**: T008
  - **Covers**: AC-1.2, AC-1.5, AC-1.6, AC-2.6, AC-5.3 (screen part)
  - **Files**: (shell)/profile/google-calendar/CalendarPanel.tsx, page.tsx, SyncProgress.tsx (new), src/modules/google/queries/calendar-screen.ts, messages/he.json, messages/en.json, tests/e2e/google-calendar.spec.ts, tests/integration/google-calendar-screen.test.ts
  - **Acceptance criteria**:
    - The states "First sync going", "Up to date" and "Not getting through" of [contracts/routes.md](contracts/routes.md). Times are in house time.
    - While the first sync is going the screen checks every 3 seconds, and stops when it ends or the screen closes.
  - **Tests** (e2e):
    - "013 AC-1.2 connecting ends with the account on the screen and one Homi calendar in Google".
    - "013 AC-1.5 the screen says it's working, and leaving doesn't stop the first sync".
    - "013 AC-1.6 the screen shows the account, when it was last updated and whether that worked".
    - "013 AC-2.6 an entry's link opens it for a member, asks a signed-out person to sign in, and is not found for another house".
    - "013 AC-5.3 while Google can't be reached the screen says since when, and that Homi keeps trying".
  - **How to test manually**:
    1. On the preview link, the screen shows your account, when it was last updated, and that it worked. Change an appointment and reload after a minute: the time is newer.
    2. Open an entry's link from Google Calendar: it opens in Homi. As House B, the same link says "not found".
    3. Locally, set the fake to "busy", change an appointment twice: saving is as quick as ever, and the screen says it isn't getting through. Set it back and run `npm run job -- google-calendar-sync`: the fake's page shows the latest state, once.

**Checkpoint (MVP)**: an adult's plans are in their Google Calendar and follow Homi. User Stories 1–4 work.

---

## Phase 4: User Story 5 — When syncing stops working (Priority: P2)

**Goal**: Homi never stops syncing quietly.

**Independent test**: quickstart, scenario 5.

- [x] T010 [US5] Stop and tell the adult once, with the new notification type and what the screen offers, in src/modules/google/commands/calendar/failures.ts and supabase/migrations/0047_calendar_notification.sql
  - **Blocked by**: T009
  - **Covers**: AC-5.1, AC-5.2, AC-5.3, AC-5.5, AC-6.8 (setting part)
  - **Files**:
    - supabase/migrations/0047_calendar_notification.sql (new), supabase/tests/notifications.test.sql, src/modules/notifications/rules/catalog.ts, src/modules/notifications/messages.ts (+ tests);
    - src/modules/google/commands/calendar/failures.ts (new), sync.ts, connect.ts, src/modules/google/notify.ts;
    - (shell)/profile/google-calendar/CalendarPanel.tsx, src/modules/google/queries/calendar-screen.ts, messages/he.json, messages/en.json;
    - tests/integration/google-calendar-failures.test.ts (new), tests/integration/notifications-settings.test.ts, tests/e2e/google-calendar.spec.ts, tests/e2e/notifications-settings.spec.ts, tests/e2e/production/google-calendar.spec.ts.
  - **Acceptance criteria**:
    - Every row of research R7's table. A deleted calendar and lost access end the connection and empty its token; an outage never does.
    - `calendar_sync_stopped` as in [data-model.md](data-model.md) ("Notifications"), saved in the same transaction as the failure, once per failure, only to the adult whose calendar it is. Withdrawn when a sync works again or the adult connects again.
    - The screen explains a deleted calendar and offers "Start again", and explains withdrawn access and offers "Connect Google Calendar". Both go through Google's screen and make a new "Homi" calendar.
    - Turned off, the type isn't pushed but is still listed.
  - **Tests**:
    - Integration and e2e "013 AC-5.1 a deleted Homi calendar stops the sync, tells the adult once, and the screen offers to start again".
    - Integration and e2e "013 AC-5.2 withdrawn access stops the sync, forgets the token, tells the adult once, and the screen offers to connect".
    - Integration "013 AC-5.3 an outage tells the adult once after 24 hours and goes on trying" (fixed clock), and a later outage can tell again.
    - Integration and e2e "013 AC-5.5 Google Calendar can be turned off and still shows in the list".
    - Production e2e "013 AC-6.8 with calendar off there is no Google Calendar notification setting".
    - SC-005: no failure of the table ends a connection without a notification. Nobody else in the house is told.
  - **How to test manually** (preview link, real Google, **not the backup's account**): [quickstart.md](quickstart.md), scenario 5, steps 1–3, in Hebrew and English.

**Checkpoint**: a calendar that stops says so.

---

## Phase 5: User Story 6 — Stopping, leaving and privacy (Priority: P1)

**Goal**: the house's plans leave someone's Google Calendar when they stop, leave or are erased, and Homi forgets its access.

**Independent test**: quickstart, scenario 6.

- [x] T011 [US6] Disconnect, and remove the "Homi" calendar with retries, in src/modules/google/commands/calendar/remove.ts
  - **Blocked by**: T010
  - **Covers**: AC-6.1, AC-6.3, AC-6.5
  - **Files**: src/modules/google/commands/calendar/disconnect.ts, remove.ts (new), sync.ts, src/modules/google/index.ts, src/lib/calendar/remove-after.ts (new), src/lib/jobs/googleCalendarSync.ts, src/app/google/callback/route.ts (a replaced account's calendar), (shell)/profile/google-calendar/actions.ts, DisconnectCalendar.tsx (new), CalendarPanel.tsx, src/modules/google/queries/calendar-screen.ts, messages/he.json, messages/en.json, tests/integration/google-calendar-remove.test.ts (new), tests/e2e/google-calendar.spec.ts
  - **Acceptance criteria**:
    - `disconnectCalendar` and `removeCalendars` as in [contracts/google-module.md](contracts/google-module.md) and research R9: syncing stops in the same transaction, and the calendar is deleted after the answer.
    - The job removes pending calendars **first**, also while the switch is off. After 24 hours the token is emptied either way, **also where the Google settings are missing**, because that needs no Google.
    - A calendar that was being made while the connection ended is removed too.
    - Connecting with another Google account removes the first account's calendar (plan, flagged point 4).
    - "Disconnect Google Calendar" asks first, and says the calendar will be removed with anything the adult added to it.
    - The screen shows "Being removed", checks every 3 seconds, and says the calendar may have to be deleted by hand if it doesn't work.
    - Google isn't asked to revoke anything (research R2).
  - **Tests**:
    - Integration and e2e "013 AC-6.1 disconnecting asks, removes the Homi calendar, stops syncing and forgets the access".
    - Integration "013 AC-6.3 while Google is away disconnecting isn't held up, the removal is retried, and after 24 hours the access is forgotten" (fixed clock); e2e: the screen says it may have to be deleted by hand.
    - Integration "013 AC-6.5 disconnecting the calendar leaves Google Sheets working, and the other way round"; the fake received no revoke call.
    - A calendar already gone counts as removed. A sync under way writes nothing after the disconnect.
  - **How to test manually** (preview link, real Google):
    1. With Google Sheets connected too, disconnect Google Calendar. It asks first and says the calendar will be removed. It's gone from Google, and "Export now" still works.
    2. Connect again: one new "Homi" calendar, filled.
    3. If you have a second Google account, connect with it: the first account's "Homi" calendar is gone, and the second has one.

- [x] T012 [US6] Remove the calendar when someone leaves or is removed, or the house is deleted, in src/modules/google/commands/release.ts
  - **Blocked by**: T011
  - **Covers**: AC-6.2 (leaving, removal and deleting part)
  - **Files**: src/modules/google/commands/release.ts, src/modules/google/index.ts, (shell)/profile/actions.ts, (shell)/members/actions.ts, (shell)/settings/house/actions.ts, src/app/removal-callers.test.ts, tests/integration/google-calendar-release.test.ts (new), tests/e2e/google-calendar.spec.ts
  - **Acceptance criteria**:
    - `releaseMember` ends the calendar connection too, and `releaseHouse` ends all of the house's, each in the same transaction as the leave, removal or deletion: both happen or neither.
    - `removeCalendarsAfterResponse` follows each of them. It works although the person can no longer read their old row (research R9).
    - It happens whether or not `calendar` is on.
    - After a deleted house is restored, its adults are "Not connected".
  - **Tests**:
    - Integration "013 AC-6.2 leaving, being removed or deleting the house removes the Homi calendar and forgets the access". (Erasing is T013's.)
    - removal-callers.test.ts: "013 AC-6.2 every caller of deleteHouse releases the house's calendars first".
    - If the removal or the deletion is refused, the connection is still active and still syncs.
  - **How to test manually** (preview link, real Google):
    1. Connect as adult 2, then remove adult 2 as an admin: their "Homi" calendar is gone, and adult 1's still follows Homi.
    2. Put adult 2 back with an invite: their Google Calendar screen says "Not connected".
    3. In a spare house, connect and delete the house: the calendar is gone. Restore the house: "Not connected".

- [ ] T013 [US6] Erase a person's calendar records, and describe the sync on the privacy page, in supabase/migrations/0048_google_erase_calendar.sql
  - **Blocked by**: T011
  - **Covers**: AC-6.2, AC-6.9
  - **Files**: supabase/migrations/0048_google_erase_calendar.sql (new), supabase/tests/google_calendar.test.sql, src/modules/google/commands/erase.ts, calendar/remove.ts, src/app/(public)/privacy/page.tsx, messages/he.json, messages/en.json, docs/runbooks/account-erasure.md, tests/integration/google-calendar-erase.test.ts (new), tests/e2e/public-pages.spec.ts
  - **Acceptance criteria**:
    - `google.erase_member` as in [data-model.md](data-model.md): service role only, other people's rows untouched. A connection whose calendar is still to be removed stays, marked, and is deleted for good with its token and audit entries once the removal is done or given up, at most 24 hours later.
    - The privacy page says what docs/product/privacy.md says: only the calendar Homi makes, what goes into it, and how to stop.
    - The runbook says what the calendar's part does, and that it can take up to 24 hours.
  - **Tests**:
    - pgTAP and integration "013 AC-6.2 erasing a person removes their Homi calendar, access and records, and nobody else's", with Google there and away.
    - E2E "013 AC-6.9 the privacy page says what calendar access allows, what is sent and how to stop it".
  - **How to test manually**: on the preview link, open the privacy page in Hebrew and English: it says the three things above, in plain words. Read the runbook's new section.

---

## Phase 6: Polish and cross-cutting

- [ ] T014 [US6] Sweep access, secrecy and the switch across the whole sync, and update the docs, in tests/integration/google-calendar-access.test.ts
  - **Blocked by**: T012, T013
  - **Covers**: AC-6.6, AC-6.7, AC-6.8
  - **Files**: tests/integration/google-calendar-access.test.ts (new), tests/e2e/google-calendar.spec.ts, tests/e2e/production/google-calendar.spec.ts, tests/e2e/look/every-screen.spec.ts and addresses.ts (the new screen), README.md, docs/architecture/architecture.md and docs/architecture/data-model.md ("planned" goes, and anything built differently)
  - **Acceptance criteria**:
    - Every new function the module exports, and the page, addresses and action, is tried as an outsider, a member of another house, a removed member and a login without a house. A kid has no login, so kid profiles are tried at the database.
    - The decrypted token, its ciphertext, Google's code and the client secret are searched for in pages, action answers, the server log, notifications and the audit log after a full run (SC-006).
    - One production-mode test covers every item of AC-6.8.
  - **Tests**:
    - Integration and e2e "013 AC-6.6 a kid, an outsider or another house can't reach a connection or make Homi sync to it".
    - "013 AC-6.7 the stored access appears in no page, answer, log, notification or audit entry, and no other member can use it".
    - Production e2e "013 AC-6.8 with calendar off there is no trace of it, and nothing is synced".
  - **How to test manually**:
    1. On the preview link, as House B, open `/profile/google-calendar`: House B's own state, with nothing of House A's.
    2. `npm run test:e2e -- --project=production-mode`: passes.

---

## Phase 7: Release

- [ ] T015 Release the sync: run the quickstart and write specs/013-calendar-sync/release-notes.md
  - **Blocked by**: T014
  - **Covers**: none. This task checks SC-001–SC-007 with real Google.
  - **Files**: specs/013-calendar-sync/release-notes.md (new), quickstart.md, tasks.md
  - **Acceptance criteria**:
    - `npm run check:ac` reports all 39 criteria covered.
    - The notes say what's new, what to turn on (`calendar`), and what the owner approved in the plan that users may notice: any save in Homi replaces the whole entry, and an account unused for 6 months may have to connect again. They also say that removing Homi in a Google account ends Calendar and Sheets, and the backup if that account holds it.
  - **Tests**: none new; the full suite passes.
  - **How to test manually**:
    1. Run [quickstart.md](quickstart.md), scenarios 1–5 and 6 (steps 1–5), on the preview link, in Hebrew and English, at phone size and laptop width.
    2. From opening the screen to seeing your appointments in Google Calendar takes under 2 minutes (SC-001).
    3. Read the release notes.
    4. (No checkbox, after merging.) On the fixed test address, stay connected overnight with a daily appointment: the next day's new occurrence is in Google.
    5. (No checkbox, after merging.) In production, check quickstart scenario 6, step 6, then turn on `calendar`, connect, change an appointment and see it arrive. Check the next morning that the nightly backup still ran.

---

## Dependencies and execution order

| Task | Blocked by |
| --- | --- |
| T001 tables, switch | — |
| T002 rules | — |
| T003 what belongs in the calendar (US3) | — |
| T004 Google's calls, the fake, guide | T002 |
| T005 connecting on the server (US1) | T001, T004 |
| T006 the screen, the check with real Google (US1) | T005 |
| T007 the sync (US1–US4) | T003, T006, **the owner's three answers** |
| T008 after every change, and the job (US3) | T007 |
| T009 the sync on the screen (US1, US2) | T008 |
| T010 when it stops (US5) | T009 |
| T011 disconnecting and removal (US6) | T010 |
| T012 leaving, removal, deleting the house (US6) | T011 |
| T013 erasure, privacy page (US6) | T011 |
| T014 access sweep (US6) | T012, T013 |
| T015 release | T014 |

- **Migrations:** T001 is 0045, T008 0046, T010 0047, T013 0048. If another migration merges first, take the next free numbers.
- **User Story 4 has no task of its own**: that Homi stays in charge comes from how the sync works, so T007 builds and tests it.

## Parallel opportunities

- **Any time:** T001, T002 and T003 touch different files and need nothing.
- **After T002:** T004, beside T001 and T003.
- **After T011:** T012 and T013.

## Implementation strategy

- **MVP (US1–US4):** T001–T009. An adult's plans are in their Google Calendar and follow Homi.
- **Then trouble and stopping (US5, US6):** T010–T013.
- **Then the sweep and the release:** T014–T015.
- Nothing is visible in production until you turn on `calendar`, so every merge is safe.
- **Batches:** a natural split is T001–T006 (ending at your check with real Google), T007–T009, T010–T014; T015 goes alone.
