# Architecture

Homi is one Next.js app on Vercel, backed by Supabase, organised as a modular monolith. This document explains how the pieces fit. The tables are in [data-model.md](data-model.md); the reasons behind each choice are in [decisions.md](decisions.md).

## Change log

- 2026-11-30: First version.
- 2026-12-01: Public repository and no-secrets policy; security baseline; release switches; backups moved to the product owner's Google Drive with public-key encryption.
- 2026-12-01: From spec 001's plan: data access through Kysely with one user-scoped transaction per request; backward-compatible migrations; release switches stored in `platform.release_switches`; manual-test-checklist check on pull requests.
- 2026-12-01: Boundary rule enforced by the dependency-cruiser `boundaries` check (T005).
- 2026-12-01: Dependencies at least 14 days old (supply-chain protection); gitleaks optional locally, required in CI (T004).
- 2026-12-01: Database layer in `src/lib/db/` (`withUserTransaction`, `withSystemTransaction`); Supabase CLI installed as an npm dev dependency (T007, decision #30).
- 2026-12-01: `db-and-integration` and `e2e` CI checks run against local Supabase inside the GitHub Actions runner; end-to-end tests at phone size in Hebrew and English (T008).
- 2026-12-01: Languages with next-intl: `<html lang dir>` set on the server from the browser's language before sign-in; money and dates formatted the same in both languages (`src/lib/format.ts`, decision #31); friendly translated error and not-found pages; `/dev/error` (outside production) to see the error page (T009).
- 2026-12-01: Design tokens, accent palettes, member colours, theme and fonts in `src/ui/` with Tailwind CSS 4 (T010, decision #32).
- 2026-12-01: First shared components (Text, Button, IconButton) on adapted shadcn/ui primitives; Radix direction provider in the root layout (T011).
- 2026-12-01: Input, Avatar, Card and Chip (T012).
- 2026-12-01: `platform` schema: audit log, release switches, job runs, and `enable_household_table` with its triggers (T013). Truncate is blocked like delete; the audit log is append-only for every role.
- 2026-12-01: `identity.houses` and `identity.members` (T014); members may change only their own language and theme.
- 2026-12-01: Convention check for household tables in `supabase/tests/conventions.test.sql` (T015): a failure names the table and each missing rule.
- 2026-12-01: `npm run setup:local`, `npm run seed` and `npm run db:reset`; the seed creates logins through Supabase's admin API and refuses production (T016). The `db-and-integration` check now also starts Supabase's sign-in service and REST API.
- 2026-12-01: Identity module (`getCurrentMember`, `updateMyPreferences`), shared soft-delete helpers in `src/lib/db/soft-delete.ts`, and the isolation, soft-delete and audit integration tests (T017). Household schemas stay off Supabase's REST API (decision #34).
- 2026-12-01: Sign-in plumbing (T018): Supabase session cookies via `@supabase/ssr`; the request proxy (`src/proxy.ts`) renews sessions, sends signed-out visitors to `/sign-in?next=…` (same-site paths only, `src/lib/safe-next.ts`) and marks signed-in pages `no-store`; `src/lib/auth.ts` for pages and server actions; `useUnsavedChanges` for forms.
- 2026-12-01: Sign-in screen and Google callback (T019). End-to-end tests also build a production-mode copy of the app (port 3101) to check what production hides; CI seeds the test logins before the end-to-end tests.
- 2026-12-01: Sign-out (this device only, same-site posts only) and the "not part of a house yet" screen (T020). Members-only pages route people without an active membership there through `requireMember()`.
- 2026-12-01: Placeholder home screen; members-only pages live in the `src/app/(app)/` route group, whose layout checks membership once (T021).
- 2026-12-01: Profile screen (T022). Signed in, `<html>` takes the member's language, direction and theme and the house's palette from `getMembership()` (once per request); before sign-in, the browser's language and the device's mode. End-to-end tests that need a signed-in screen create a throwaway member per test.
- 2026-12-02: The same-site check on form posts (sign-out) compares the `Origin` header with the request's host header (`src/lib/same-site.ts`), as Next.js does for server actions. It compared with `request.nextUrl`, which the development server always reports as `localhost`, so sign-out was refused when the app was opened at 127.0.0.1 or from a phone on the network.
- 2026-12-02: Security headers (T027, decision #36): the request proxy sets a Content Security Policy with a fresh nonce on every request; `next.config.ts` sets HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy` and `X-Frame-Options` on every response. Both come from `src/lib/security-headers.ts`.
- 2026-12-02: Release switches in use (T028): `isReleased` / `requireReleased` in `src/lib/release.ts`, read once per request as the signed-in person; the `foundation` switch added, off. How to flip one: `docs/runbooks/release-switches.md`.
- 2026-12-02: Server log (T029, decision #37): `log` in `src/lib/log.ts` writes one JSON line per entry with emails, tokens, passwords and cookies removed; `src/instrumentation.ts` logs every unexpected server error and redacts everything else the server prints, Next.js's own error reports included.
- 2026-12-02: Before sign-in the app is always in Hebrew (product owner); the `Accept-Language` reading is gone. End-to-end tests that check English sign in a member whose language is English (`openAsMember` in `tests/e2e/helpers.ts`).
- 2026-12-03: Production guards (T030): `isProduction` in `src/lib/env.ts` is the one check for "is this production"; in production the request proxy answers the translated page-not-found for every `/dev/` address before anything else runs, and each developer page still checks for itself. Production still refuses to start with `TEST_USER_PASSWORD` set, and the seed refuses to run there.
- 2026-12-03: Preview and branch checks (T023, decision #38): every pull request checks that its Vercel preview uses the test database and refuses visitors who aren't signed in to Vercel (`preview-environment`, `preview-protection`), and that `main`'s rules are in place (`branch-rules`, skipped with a note while the repository is private).
- 2026-12-04: Migrations on the test project (T024, decision #40): every pull request applies its migrations to `homi-test`, seeds it and checks every test login can sign in (`migrate-test`). The settings come from Supabase's Management API at run time, so GitHub holds no copy of the test project's keys.
- 2026-12-04: Migrations on production (T025): every merge to `main` applies new migrations to `homi-prod` (`migrate-prod`). A guard step first checks the job can't seed and targets the production project only; a failed run is emailed by GitHub to whoever merged.
- 2026-12-04: Fixed test address (decision #41): after every merge the `sync-test-branch` workflow moves the `test` branch to `main`; Vercel deploys it as a preview on `homi-test`, at a branch address that always shows the latest `main`.
- 2026-12-04: Sign-in limit (T031, decision #44): Homi counts failed password sign-ins per email (hashed) in `platform.sign_in_failures`; 5 within 15 minutes refuse that email for a while. The check runs as a signed-out visitor (`withVisitorTransaction`, database role `anon`), which can only call `platform.sign_in_blocked` and `platform.record_sign_in_failure`. Supabase's own limit can't protect one account: it counts Homi's server's address.
- 2026-12-04: Scheduled jobs wired (T026, decision #43): Supabase Cron calls `platform.call_job`, which reads the app's address and the job secret from Supabase Vault and posts to `/api/jobs/<name>` through pg_net; on the test project it targets the fixed test address with Vercel's automation bypass secret. The `heartbeat` job runs every 10 minutes; `src/lib/jobs/` holds the registry, the runner that records `platform.job_runs`, and the secret check.
- 2026-12-04: Fixed test address (decision #42): the workflow now also calls a Vercel deploy hook for `test` (secret `VERCEL_TEST_DEPLOY_HOOK`), because the push alone produced no `test` deployment; it can also be run by hand.
- 2026-12-05: Bottom sheets and dialogs pass the Content Security Policy (T033, decision #45): Radix's scroll-lock `<style>` tag is signed with the page's nonce, read in the browser from the page's own signed scripts.
- 2026-12-05: The Content Security Policy allows `style` attributes (`style-src-attr 'unsafe-inline'`, decision #46, product owner): Radix writes some into the server's HTML, and the policy was blocking them on every page with a checkbox. `<style>` tags and scripts still need the nonce.
- 2026-12-05: The component gallery's switches (T034, decision #47): on `/dev/ui` only, outside production, `?lang=`, `?theme=` and `?palette=` override the language, theme and palette the root layout puts on `<html>` (`src/lib/gallery-preview.ts`, read in `src/app/layout.tsx` and `src/i18n/request.ts`).
- 2026-12-05: Installable app (T035, decision #48): `src/app/manifest.ts`, icons in `public/icons/` and `src/app/apple-icon.png` (made by `npm run icons`), iPhone home-screen tags and a theme colour per theme in the root layout. No service worker yet.
- 2026-12-06: Nightly backup built (T036, decision #49): `.github/workflows/backup.yml` dumps production with the Supabase CLI in three parts (roles, schema, data), packs and encrypts them with age, uploads with rclone and keeps the newest 30 (`scripts/backup/prune.sh`). `scripts/check-backup.ts` fails the run if it could upload or log data or hide a failure. It also runs on pull requests that change it.
- 2026-12-06: Dependabot proposes security fixes only; routine dependency updates are made on purpose (decision #52, product owner).
- 2026-12-06: Acceptance coverage (T038, decision #51): the `acceptance-coverage` CI check (`scripts/check-ac.ts`) fails if a spec's acceptance criterion is in no test name and isn't a declared manual-only exception. Testing table gains the database tests; the backup row no longer says `pg_dump`.
- 2026-12-07: Acceptance coverage checks a spec only once it has a `tasks.md` (decision #53).
- 2026-12-07: Test names start with the spec number from spec 002 on, and acceptance coverage is required task by task (decision #54).
- 2026-12-07: Photos (spec 002, T006, decision #57): the private `photos` bucket, made smaller on the phone (512 px for members, 1600 px for covers), served through the app's own `/photos/…` address instead of signed links; not in the nightly backup.
- 2026-12-06: Restoring a backup (T037, decision #50): `docs/runbooks/restore-backup.md`; `npm run backup:verify` restores a copy into a throwaway local database (`homi-restore`) and compares every table's row count with the copy and the source.
- 2026-12-07: The server log also removes invite tokens: whatever follows `/join/` in a logged address (spec 002, T013).
- 2026-12-07: In production the request proxy sends developer addresses to `/_page-not-found`, an address that can never be a page, instead of Next.js's own `/_not-found`: Vercel answered that one with status 200 (found in the T039 release check). The translated "page not found" now comes with a 404 there too.
- 2026-12-08: Money's plan (spec 003): bill periods are worked out from the bill when needed, so no job creates them (decision #58); the income job runs hourly and fills missing months; the remove and leave actions call `finance.endIncomeOf` before identity's change, in the same transaction (decision #60); the module structure gains `arithmetic/` for finance's pure functions.
- 2026-12-08: The seed puts the test logins back even after manual testing on the test address moved them (a house made while testing is deleted, other memberships end as "left"); `migrate-test` failed on re-seeding before this.
- 2026-12-08: Without `NEXT_PUBLIC_APP_URL`, the app's own address is Vercel's branch address (`VERCEL_BRANCH_URL`), falling back to the deployment's address. Invite links made on the fixed test address now point to it, not to the one-off deployment address (manual test D1).
- 2026-12-08: Typed text (names, house names) keeps its own direction on a screen in the other language: `Text`'s `userText` and `UserText`, and `isolate()` for names inside translated sentences (manual test, spec 002).
- 2026-12-09: Money's two shared helpers (spec 003, T001): `src/lib/money.ts` reads typed amounts as text into agorot (`parseShekels`, dot or comma as the decimal mark, at most two decimals, ₪0.01 to ₪9,999,999.99) and checks every amount read from the database (`toAgorot`); `src/lib/months.ts` holds days and months as `YYYY-MM-DD` and `YYYY-MM` strings, with `todayIn(timeZone)` the only place a time zone enters. Lint refuses `getMonth`, `getDate`, `getFullYear` and `getDay` (and their UTC forms) in `src/modules/finance/`.
- 2026-12-09: Money's database (spec 003, T002–T003): migration 0012 adds the `finance` schema (14 household tables, composite keys inside the house, the commit-time check `finance.check_expense_months`, `finance.add_default_categories` run for every existing house), the `money` setup step and the `finance` release switch, off. The finance module starts with `setUpHouseMoney`, which the new-house action calls right after `createHouse` in the same transaction, and `listCategories`; its refusals are `FinanceError` codes, translated in `financeErrors`.
- 2026-12-09: Expenses (spec 003, T008–T009): `src/modules/finance/expense-months.ts` is the one place that writes an expense's month rows (its parts through `splitOverMonths`, its refund shares through `refundShares`, months it no longer covers soft-deleted). The money pages live under `src/app/(app)/money/`; every page starts with `moneyPage()` and every action with `moneyAction()` (`money-server.ts`), which answer "page not found" while `finance` is off in production, and a unit test checks that each one does.
- 2026-12-09: The month summary (spec 003, T010): real amounts are summed by the database from `expense_months`, unpaid bills' parts come from `billPeriods` through `queries/loadBills.ts` (the one reader of bills), and `summarizeMonth` puts them together. `scripts/seed-money.ts` seeds Test House A's month of example money, rebuilt on every seed run (its old rows removed with triggers off for that step only).
- 2026-12-09: Recurring bills (spec 003, T011–T012): `confirmBillPeriod` locks the bill's row, so two "Paid" taps at once make one expense (the second is told it's already paid); a variable bill's real amount sets its amount from the next payment on. The "Bills waiting for you" card is on the home and money screens.
- 2026-12-09: Income (spec 003, T015): `src/modules/finance/income-due.ts` is the one place that adds recurring income's monthly entries (after setting up or restoring income, and in the hourly `finance-income` job, `src/lib/jobs/financeIncome.ts`, migration 0013). Identity gains `listActiveMemberIds` and `listHousesForJobs`, so finance never reads identity's tables.
- 2026-12-09: "Money basics" (spec 003, T024): identity's setup steps gain `money` (house-wide, admins only); the guided steps become four while `finance` is released (house, you, members, money), and the app leaves `money` off the checklist while it isn't. `finance.saveMoneyBasics` finishes the step through `identity.finishSetupStep`.
- 2026-12-09: Money's access sweep (spec 003, T025): every finance command and query is tried as admin, adult, another house's member, a newcomer and a removed member, and every change is checked in the audit log. A production-mode end-to-end test signs a member in with session cookies made by Supabase's own library (production has no password sign-in) and checks every money address answers "page not found" while `finance` is off.
- 2026-12-11: The app's server functions run in Dublin (`dub1`), next to the Supabase projects in Ireland, set in `vercel.json` (spec 006, T001, decision #63). `scripts/measure-speed.ts` measures the deployed app (decision #64).
- 2026-12-11: `migrate-test` first compares the branch's migrations with `homi-test`'s (`scripts/test-migrations-plan.ts`, decision #62): when only another open pull request's migrations are ahead, it skips the push instead of failing; when both differ, it fails, naming both.
- 2026-12-11: CI's e2e job may run for 35 minutes instead of 20: spec 006's desktop projects add tests, and installing the browsers once took 12 minutes on its own.
- 2026-12-11: The app frame (spec 006, T003): every members' screen sits in the `src/app/(app)/(shell)/` route group, whose layout draws the top bar, the drawer (phones) or sidebar (from 1024 px) and the quick-add button. What the navigation lists is in `navigation.ts` there, filtered by release switches on the server. Visitors' screens and guided setup use `CenteredCard` instead and have no navigation. Addresses didn't change.
- 2026-12-11: Money on the frame (spec 006, T007): money's screens moved into the `(shell)` route group (addresses didn't change). Money has an item in the navigation and the expense is the "+"'s one kind, both on the `finance` switch. Every money screen is drawn by `MoneyScreen` (top bar, money's section bar, content), and an Undo after a delete keeps its message open, "Undoing…", until the record is back on the screen: the frame refreshes the screen and says when it's shown (`screen-refresh.ts`).
- 2026-12-12: Realtime shopping list: private broadcasts with ids only, and screens reload from the server (spec 005 plan, decision #68).
- 2026-12-12: The `shopping` schema and release switch (spec 005, T002, migrations 0014 and 0015). Shopping's SQL takes money's ids as arguments and never reads finance's tables (`shopping.add_main_list(house, category)`). Nothing visible yet.
- 2026-12-12: The `shopping` module's first code (spec 005, T004): its errors (codes written with dashes, like finance's), the 12 item groups in their fixed order, the name rule (`normalizeName`, `nameKey`, the same as the database's `name_key`), input schemas, and `setUpHouseShopping`, which the new-house action calls after `setUpHouseMoney` in the same transaction. Finance gains `findDefaultCategory`.
- 2026-12-12: Finance for shopping trips (spec 005, T005): `createShoppingExpenses` makes a finished trip's must and nice-to-have expenses (source `shopping`, an amount of 0 makes none), checked like any expense; `listExpensesBySource` gives a trip's expenses as they are now in money, so shopping history never keeps its own copy of amounts. A trip whose expenses already exist is refused (`already-recorded`), as a second guard behind the trip lock.
- 2026-12-12: Shopping items (spec 005, T006): `listLists`, `getCurrentTrip` and `suggestItems` (one SQL query, research R3; it reads all of a house's past items, fine at a household's size, a trigram index if it ever isn't), and `addItem`, `updateItem`, `removeItem`/`restoreItem` and `setChecked`. Adding a name that's on the trip returns the existing item (`on conflict do nothing` on `trip_items_name_once`, so two adds at once keep one). Every change refuses a finished trip (`not-current`), checked first and again by the database.
- 2026-12-13: Live updates for shopping (spec 005, T003): after a trip or an item changes, a trigger sends `{ list_id, trip_id }` on the house's private Realtime channel `shopping:<house>` (migration 0016); only the house's members may receive it, and nobody may send. Realtime checks this when a phone joins and when its sign-in is renewed, not on every message.
- 2026-12-13: Shopping's screens (spec 005, T008): `/shopping` and `/shopping/lists/[id]`, and Shopping in the menu after Money. Every shopping page starts with `shoppingPage()` and every action with `shoppingAction()` (`shopping/shopping-server.ts`), which answer "page not found" unless both the `shopping` and `finance` switches are on (shopping writes expenses); a unit test reads every page and action file to check. The menu can now ask for several switches (`feature: ["shopping", "finance"]`). Adding, changing, removing and undoing wait for the server, then the screen is drawn again from the server's data; each button keeps its loading state until the screen shows the change. With no answer from the server it says "Not saved. Try again" (with "Try again"); a refusal says its reason; either way nothing changes (research R11).
- 2026-12-13: Live shopping screens (spec 005, T009): `LiveRefresh` on Shopping and on a list joins the house's private channel (`shopping:<house>`) and, when a change is for what the screen shows, draws it again from the server (`router.refresh()`), at most once every 500 ms. It also refreshes when the phone wakes, comes back online or the channel joins (the first join too, so a change between drawing the screen and joining isn't missed), and never while offline (a failed refresh would load the browser's "no internet" page). The screens share one channel per house (`house-channels.ts`): Supabase hands back the open channel for a topic, so a screen that closed its own would leave the next screen deaf. The channel waits for the sign-in token before joining, since a private join without it is refused. No list data travels through Realtime, only the list's and trip's ids. CI's e2e job now starts Realtime too.
- 2026-12-13: "Shopping item" in "+" (spec 005, T010): `/shopping/add?list=&back=` adds to the Supermarket list, or the list given or picked, with the list page's add field (`AddItemField`, now shared), then goes back (`?back=`, same-site only) with a message saying where it went. With money and shopping both on, "+" has two kinds, so it opens their menu (spec 006, AC-1.6); quick-add kinds can ask for several switches, like menu entries.
- 2026-12-13: Spec 005 T016: a quick list is archived when finished, and its unchecked items can be moved to a recurring list's current trip in the same transaction (shopping's `finishTrip`). Moved items, like carried-over ones, take the finisher as their adder, because the audit trigger stamps `created_by`.
- 2026-12-13: Spec 005 T014–T015: money's delete-category action also moves the shopping lists that use the category, in the same transaction (the finance module still doesn't know shopping; a source test checks every caller). Shopping lists are reordered one place at a time by module commands that lock the rows first. A renamed Supermarket list shows its own name everywhere (`listName`, `isTyped` in `shopping/list-name.ts`).
- 2026-12-13: The "Shopping" setup step (spec 005, T019): identity's checklist gains `shopping` (house-wide, admins only); the guided steps become five while shopping is released (house, you, members, money, shopping), worked out in `setup/next-step.ts` from `setupReleases()`. `shopping.saveShoppingSetup` adds the ticked items as Supermarket regular items and to its current list, then finishes the step through `identity.finishSetupStep`, in one transaction.
- 2026-12-13: Spec 005 T020: one access and audit test over every shopping command and query (tests/integration/shopping-access.test.ts), a production-mode check that shopping is "page not found" while switched off, and example shopping for Test House A in the seed (scripts/seed-shopping.ts), linked to the money seed's expenses.
- 2026-12-14: Tasks' plan (spec 007): the `tasks` module owns tasks, series, events, comments and photos; occurrences of repeating tasks are rows up to 60 days ahead, made on save and by the daily `tasks-occurrences` job, with later dates worked out for the calendar (decision #73); task and event photos in the `photos` bucket under the tasks module's own rules (#74); a task's expense is read from money by source, and `finance.createExpense` takes the source from server code only (#75); the remove and leave actions call `tasks.releaseMemberTasks` before identity (#76); the calendar is drawn with our own components (#77).
- 2026-12-14: Tasks schema (spec 007, T001, migration 0017): eight household tables (events, participants, series, rotation, acceptances, tasks, for whom, comments), the `tasks` switch, and a restrictive policy so only a comment's author writes or changes it. Text rules in SQL: `tasks.is_line` (one line, trimmed, single spaces) and `tasks.is_text` (several lines, trimmed).
- 2026-12-14: The tasks module's first code (spec 007, T002): `TaskError` codes, input schemas, `rules/status.ts` (one table of what moves a task between statuses), and `releaseMemberTasks`, which the remove and leave actions call before identity's change (decision #76); the removal-callers check covers it.
- 2026-12-15: Task and event forms keep what was typed when the server answers with an error (`src/lib/send-form.ts`); found in the owner's tests of PR #118.
- 2026-12-15: Every other form with fields (money, profile, house settings, setup, members, joining, new house, test sign-in) keeps what was typed after a server error too (`sendKeepingValues`); adding a category empties its form itself after a save.
- 2026-12-15: "Did this cost anything?" (spec 007, T014): `finance.createExpense` takes an optional third argument `{ source: "task", sourceId }` that only server code passes, after `tasks.getTaskForExpense` re-checks the task; the money form's hidden task id alone can't make a link. The task page reads its expenses through `finance.listExpensesBySource("task", …)`, as shopping history does.
- 2026-12-16: Photos on tasks and events (spec 007, T016, migration 0018): `tasks.task_photos` and `tasks.event_photos`, one row per photo, with a trigger refusing an 11th that isn't removed; the tasks module's own path functions (`tasks.photo_house`, `may_read_photo`, `may_upload_photo`) and two storage policies next to identity's. `addPhoto` stores the file with the person's own session, then writes the row; removing soft-deletes the row and keeps the file.
- 2026-12-16: Repeating tasks (spec 007, T018, migration 0019): `src/modules/tasks/series.ts` is the one place that makes a series' occurrences (each a `tasks.tasks` row with `occurs_on` and `occurrence_number`), when a repeating task is saved and in the daily `tasks-occurrences` job (`src/lib/jobs/tasksOccurrences.ts`). A date the series already has a row for, deleted or not, is never made again, so the job is idempotent and a "just this one" delete stays deleted. Accepting one occurrence records the member's acceptance of the series (`series_acceptances`) and accepts all their waiting occurrences of it.
- 2026-12-16: "Just this one" and "from now on" (spec 007, T019): an occurrence needs a scope to be changed or deleted. "From now on" splits the series at the occurrence (`splitSeries`): the old series ends the day before, a new one carries on (its rotation starting with that turn, "after N times" counting what's left) and every later occurrence moves to it, so it never makes a date twice. Deleting "from now on" deletes the new series with its occurrences under one `deleted_at`, which "Deleted" shows as one item and restoring brings back. An occurrence deleted "just this one" is marked `detached`, which the daily job reads as "keep this date empty".
- 2026-12-16: Repeating tasks on the screens (spec 007, T020): the task form's "Repeat" section (`RepeatFields`) sends the rule as JSON with the turns in order, and the action adds the first date (the task's own date) in `repeat-form.ts`; when editing an occurrence they are sent only if changed, since re-sending the same turns "from now on" would restart them. Saving or deleting an occurrence asks "Just this one" or "From now on" (`ScopeDialog`). The task page says the rule in words (`repeat-words.ts`, Intl weekday names and lists). The calendar shows dates beyond the 60 days already made, worked out from the rule, faded and marked as repeating (the `CalendarEntry` `repeatingLabel`), each opening the series' next real occurrence. A one-off task can't be turned into a repeating one when editing yet.
- 2026-12-16: Spec 007 T021: one access and audit test over every tasks command and query (tests/integration/tasks-access.test.ts: the house's admin and adult, another house, a newcomer, a removed member, and the database with no session), a browser test of removing an adult, a production-mode check that tasks, the calendar and events are "page not found" while switched off, and example tasks and events for Test House A in the seed (scripts/seed-tasks.ts, fixed ids put back on every run), linked to the money seed's expenses.
- 2026-12-16: Review fixes for spec 007 T019–T021 (migration 0020): a series records the one it was split off (`series.split_from`), so "from now on" on an earlier date also reaches series split off later (their kept occurrences move, the rest are made again); an occurrence deleted "just this one" moves with a split, so its date stays empty; an occurrence whose series was deleted is a task of its own; "from now on" can end the turns (`rotation: null`); a new date, or a different person on a task with turns, is "just this one" only; "after N times" in the form counts what's left. The seed makes the repeating trash once.
- 2026-12-16: Notifications planned (spec 008): the sender claims, commits, then sends, with per-device deliveries; withdrawing what no longer applies; the service worker; the bills-waiting job; jobs named. Decisions #78–#83.
- 2026-12-17: After the independent review of spec 008's batch: a reminder still waiting to be sent is withdrawn when its time changes, its task goes to someone else (reassigned or declined) or its event is deleted; the reminders job only looks at houses the jobs serve; erasing a person also removes their notification audit entries (migration 0029, decision #86).
- 2026-12-17: Today's sections (spec 008, T019): the home page reads them through the tasks and shopping functions of T018, each behind its feature's switch, in small server components beside the page (`TodayWaiting`, `TodayItems`, `TodayOpenPool`, `TodayComingUp`, `TodayShopping`, sharing `TodaySection`); the buttons are Tasks' own (`AnswerButtons`, `TakeButton`).
- 2026-12-17: Today's queries (spec 008, T018): tasks gains `listToday`, `listOpenDueSoon` and `listEventsComingUp`, shopping `listCurrentListCounts`, all read on the house's clocks, for Today's sections (T019).
- 2026-12-17: Spec 008 T017: one access and audit test over every notifications command and query a person calls (tests/integration/notifications-access.test.ts: the person, another member of the house, another house, a newcomer, a removed member, and the database with no session; audit rows readable only by their person), a check that every notification link opens a members-only page (src/app/notification-links.test.ts), the production-mode check extended to the house defaults and the action route, and example notifications and quiet hours for Test House A in the seed (scripts/seed-notifications.ts: every type for both adults, read and unread, already sent so nothing is pushed).
- 2026-12-17: Removed and erased members (spec 008, T016): the remove and leave actions call `notifications.releaseMember` with `releaseMemberTasks`, in the same transaction, so nothing more reaches a person who left; `notifications.eraseMember` is ready for the erasure spec (decision #85).
- 2026-12-17: Personal notification settings (spec 008, T015): Profile → Notifications gains "What to get" (each type of a released feature on or off; off still shows in the list) and "Quiet hours" (up to 10 periods, every day or from a day to a day, on the house's clocks, the zone named). Changes apply to notifications made afterwards.
- 2026-12-17: Sending reminders (spec 008, T014): the `tasks-reminders` job (every 5 minutes, migration 0027) sends each due reminder once per time: a task's to its assignee (none while Open; Done for a to-do), an event's to its adult participants. One found more than a day late is marked handled without sending.
- 2026-12-17: Reminders on tasks and events (spec 008, T013, migration 0026): each task with a date and each event has a reminder, starting from the house's default (House settings → Notification defaults). The tasks module works out when it comes on every save (`rules/remind-at.ts`, `reminders.ts`: 09:00 house time for dates without a time) and marks one already passed as handled, so saving never sends something late. Sending them comes with the `tasks-reminders` job (T014).
- 2026-12-17: Acting from a notification (spec 008, T012): `POST /api/notifications/<id>/action` (same site, signed in, the person's own notification, a button it offers) and the list's buttons both call the same module functions as the app's buttons (`notifications/act-core.ts`); a button that no longer applies answers 409 with why, and changes nothing. The list shows only buttons that still apply. A tap opens the link with `?from=notification`, and a task's page then shows its buttons first.
- 2026-12-17: "Nobody has taken" (spec 008, T011): the `tasks-unassigned-soon` job (hourly at minute 20, migration 0025) tells every adult once about an Open task due within 2 days: an appointment within 48 hours, a to-do's date counted from 09:00.
- 2026-12-17: Shopping and bill notifications (spec 008, T010): "I'm going shopping" tells the other adults, and "not going" or finishing takes it back; the `finance-bills-waiting` job (hourly at minute 25, migration 0024) tells every adult about a payment whose date is today, from 09:00, once; paying it takes it back. `shopping.getTripState` and `finance.getBillPeriodState` say whether a notification's buttons still apply.
- 2026-12-17: Task notifications (spec 008, T009): the tasks commands enqueue "asked", "answered" and "new comment", and withdraw what no longer applies, in the same transaction as the change (`src/modules/tasks/notify.ts`). A repeating task asks each person once per series (`series:<id>:asked`). The task actions then send the house's due notifications right after the response (`sendHouseAfterResponse`; `sendDue` takes a `houseId`).
- 2026-12-17: The notification list (spec 008, T008): `/notifications`, the bell in the frame (the top bar on phones, the sidebar on computers), and marking read. A screen opened from a notification carries `?n=<id>`: the frame marks it read with a server action, then drops `n` from the address. The service worker also posts the tap to `POST /api/notifications/read` (same site, signed in, own rows only). A deleted task's page now says it was deleted, with a way to "Deleted tasks", instead of "page not found".
- 2026-12-17: CI runs the end-to-end tests in 4 parallel parts (`e2e-part`), and the required `e2e` check passes only when all 4 pass (decision #84).
- 2026-12-17: The service worker (spec 008, T005): `public/sw.js` shows phone notifications and handles taps and buttons, with no `fetch` handler and no caching (decision #79). The Content Security Policy gains `worker-src 'self'`, the request proxy leaves `/sw.js` alone, and it's served `no-cache`.
- 2026-12-17: Sending notifications (spec 008, T004): `web-push` 4.0.0 and the push keys (required in production and on previews), the sender (`sendDue`: claim, commit, push, record each device's result), and the `notifications-send` job every minute (migration 0022). The job registry has a second kind of job that runs its own transactions, so none stays open while waiting on a push service (decision #80).
- 2026-12-17: The notifications module's first code (spec 008, T002): its errors, input checks, the catalog, quiet hours, device labels and the retry plan, as pure rules in `rules/`; identity gains `listAdults` and `getNotificationProfiles`. The house-clock helpers (`localDayAndTime`, `zonedMoment`) move from the tasks module to `src/lib/zoned-time.ts`, so notifications uses them without importing tasks (tasks will call notifications).
- 2026-12-18: Fewer trips to the database (spec 006, T006, research R2 steps 1 and 2): all the release switches are read in one query (`readReleaseSwitches`, `src/lib/release-switches.ts`), in the same transaction as the person's membership, once per request (`readRequestBasics` in `src/lib/auth.ts`, behind `getMembership` and `getReleaseSwitches`). Before, each page used one transaction for the membership and one per switch. Step 3 (`getClaims` instead of `getUser`) is not done.
- 2026-12-18: The dashboard's screens (spec 009, T011–T018): `/money` draws `getDashboard` behind `dashboard` (the old month summary stays for when it's off): on computers the trend sits above the expense list in the wide column, and the tiles, pie, must/nice, budgets, stores, tags, upcoming bills and "Compared with" in the side column. New pages `/money/categories/[id]` (`getCategoryHistory`) and `/money/year` (`getYear`), charts on a tag's page, and Today's budget section, each behind `dashboard`; `release-gate.test.ts` checks each on the code. Every chart's figures are also in a hidden table. `scripts/seed-budgets.ts` gives Test House A budgets, bills due soon and a year of history.
- 2026-12-19: The old month summary is gone (spec 009, T020, research R11): `/money` always draws `getDashboard` wherever `finance` is released. The `dashboard` switch row stays and still gates Budgets, budget alerts, a category's page, the year view, tag charts, Today's budget section and the links to them. `getMonthSummary` stays in the finance module (its tests and spec 003's numbers rely on it).
- 2026-12-19: Money's actions send notifications right away (spec 009 follow-up): `revalidateMoney()` became `afterMoneyChange()`, which also calls `sendHouseAfterResponse` for the person's house, as tasks and shopping already did. Budget alerts no longer wait for the `notifications-send` job.
- 2026-12-19: From spec 009's first test round: each category has its own colour, from 24 (decision #91, migration 0033); the bell and notifications list update live on the person's private Realtime channel, listened to by `NotificationsLive` in the frame (decision #92, migration 0034); the money month's links keep its category filter and comparison (`month-view.ts`); an expense's description and tags are outside "More details".
- 2026-12-19: Documents and renewals planned (spec 010, plan): the `documents` module and schema, renewal tasks as ordinary tasks with `renewal_document_id` and `renewal_kind`, a document reading its task's state rather than being told (decision #93), the hourly `documents-renewals` job from 09:00 house time (decision #94), snoozes as rows the job turns into notifications (decision #95), and files in their own private `documents` bucket, readable only while they're a live document's current file (decision #96).
- 2026-12-19: Document files built (spec 010, T013): `/document-files/<path>` and the proxy leaving its `Cache-Control` and content security policy to the route.
- 2026-12-19: Document files in the screens (spec 010, T014): a file is sent with the form or from the document's page to a server action, which uploads it then attaches it; server actions accept up to 4 MB (`next.config.ts`, was Next.js's 1 MB) so a 3 MB PDF fits.
- 2026-12-19: Renewals made on time (spec 010, T016): the `documents-renewals` job (hourly at minute 35, migration 0038) runs `createDueRenewals`; `ensureRenewal` sends "Renewal coming up" to every adult but the one whose save made the task, through `notifications.enqueue`, and the documents actions send the house's due notifications right after the response.
- 2026-12-19: Snoozes (spec 010, T017): `documents.snoozeRenewal` stores a `renewal_snoozes` row for 09:00 house time, 1 or 7 days on, replacing the person's waiting one; the same job then sends each due one that still applies as a new "Renewal coming up" to that person only, and marks every due one handled.
- 2026-12-21: Spec 010, T020–T023: "Renewed until?" is a bottom sheet on the task page that calls documents' `recordRenewalAction`; tasks' `getRenewalTasks` now also answers who cancelled (or deleted) a renewal task, for "Renewal cancelled by <name>". Today reads `listUpcomingRenewals` only while `documents` and `tasks` are released. Erasing a member calls `documents.erase_member` (migration 0039, service role only), which answers every file path for the bucket. The seed's example photo is a committed made-up image in `scripts/seed-files/`; its PDF is generated by `scripts/seed-documents.ts`.
- 2026-12-22: Spec 011's plan: a seventh module, `google` (constitution 3.1.0), for each adult's connection to Google; Google Sheets and Drive APIs as a new external service called from the server only; an hourly `google-sheets-refresh` job; three new settings (decisions #97–#101).
- 2026-12-25: Spec 011's task list: disconnecting Google Drive empties Homi's token but doesn't ask Google to revoke it, since that ends every client of the Google project, the nightly backup's included; a kept spreadsheet is tried once a night (spec 011, research R4, R9).
- 2026-12-25: Google tables built (spec 011, T001): the `google` schema (migration 0040) with own-member rules, no access at all to the token table for the signed-in role, an audit trigger that logs `[secret]` instead of the token, and an audit-log rule that shows a person's Google history only to them. The `export` release switch exists, off.
- 2026-12-25: The `google` module's server side (spec 011, T002–T006): Google is called with plain `fetch` through one small client, with a fake Google for tests and local runs (`npm run fake:google`); `/google/connect` and `/google/callback` connect an adult's Drive with signed state, PKCE and two short-lived cookies; the three Google settings are optional, and the app starts without them.
- 2026-12-25: "Export now" built (spec 011, T007–T009): `/money/export` starts an export and the work continues after the response (Next.js `after`, up to 300 seconds), as the adult and with no transaction open while Google answers; `withUserSnapshot` in `src/lib/db/` reads many things from one moment (`repeatable read`).
- 2026-12-25: The nightly copy built (spec 011, T010–T011): `google-sheets-refresh` (migration 0042) looks as the service role only for which spreadsheets are due and whose login each belongs to (`identity.listLoginsForJobs`), then refreshes each one as its adult; the job address's time limit goes from 60 to 300 seconds; `npm run google:next-night` lets a night pass on the local database.

## At a glance

| Piece | Runs on | Responsible for |
| --- | --- | --- |
| Next.js app (React + Node, TypeScript) | Vercel (Hobby, free), server functions in Dublin (`dub1`, `vercel.json`) next to the database | Screens, server actions and API routes, all business logic in modules, scheduled-job endpoints, sending push notifications |
| Postgres | Supabase (Free) | All data, one schema per module, Row Level Security, audit triggers |
| Supabase Auth | Supabase | Google sign-in (production), email + password (local and test only) |
| Supabase Storage | Supabase | Photos and document files, per-house paths, access rules |
| Supabase Realtime | Supabase | Live updates of the current shopping list on every phone |
| Supabase Cron (pg_cron + pg_net) | Supabase | Calls the app's protected job endpoints every minute / daily |
| Google Sheets and Drive APIs | Google (free standard tier) | An adult's money copied into a spreadsheet in their own Drive, created and refreshed only by Homi's server (spec 011) |
| Nightly backup | GitHub Actions (free) | A dump of the production database (Supabase CLI), encrypted with the product owner's public key, uploaded to a private folder in the product owner's Google Drive |

## Repository layout

```
homi/
  .specify/            Spec Kit: constitution, templates, scripts
  docs/product/        product documents (behaviour)
  docs/architecture/   this document, data model, decisions, UI components
  specs/               one folder per feature: spec.md, plan.md, tasks.md
  supabase/            migrations, seed data, local config
  src/app/             Next.js routes: screens, server actions, API and job endpoints
  src/modules/         identity, tasks, finance, shopping, documents, notifications, google
  src/ui/              shared component library (design system)
  src/lib/             cross-cutting helpers: db client, auth, i18n, money, dates
  tests/e2e/           Playwright end-to-end tests
```

One repository, one deployable app. No monorepo tooling until there is a second deployable.

## Modules

| Module | Owns | Database schema |
| --- | --- | --- |
| `identity` | houses, members, roles, invites, house settings | `identity` |
| `tasks` | tasks, repeating series, rotation, comments, events, participants, calendar queries | `tasks` |
| `finance` | expenses, month allocations, recurring bills and periods, income, categories, stores, budgets, dashboard queries | `finance` |
| `shopping` | lists, regular items, cycles, cycle items | `shopping` |
| `documents` | documents and their renewal link | `documents` |
| `notifications` | push subscriptions, preferences, quiet hours, the notification queue and in-app list, weekly digest | `notifications` |
| `google` | each adult's connection to Google and its encrypted token, the spreadsheets Homi made and their runs; later Calendar sync | `google` |

Shared infrastructure (not a business module): the audit log (`platform` schema), the database client, auth helpers, i18n, money and date utilities in `src/lib/`.

### Module structure

```
src/modules/finance/
  index.ts        public API: the only file other code may import
  commands/       functions that change data (createExpense, finishShoppingTrip...)
  queries/        functions that read data (monthSummary, listExpenses...)
  schemas.ts      Zod input schemas and the types derived from them
  db/             internal data access for this module's schema only
  *.test.ts       unit and integration tests next to the code
```

Modules with pure rules (no database) keep them in `rules/`, each with its unit test: tasks' status and occurrences, notifications' catalog, quiet hours, device labels and retry plan. Helpers that more than one module needs and that hold no business data, such as the house-clock times in `src/lib/zoned-time.ts`, live in `src/lib/`.

### Boundary rules

1. Other code imports only `src/modules/<module>/index.ts`. The `boundaries` check (dependency-cruiser, `npm run check:boundaries`) fails on any deeper import across modules, on `src/ui` importing a module, and on circular imports.
2. A module's SQL touches only its own schema. Foreign keys across schemas are allowed only to `identity.houses` and `identity.members` (every row belongs to a house and points to members).
3. Cross-module effects are **direct calls** to public functions. When both sides must succeed together, the caller passes its transaction so they commit or roll back as one. Examples:
    - `shopping.finishTrip()` calls `finance.createShoppingExpenses()` in the same transaction.
    - The new-house action calls `finance.setUpHouseMoney()` and then `shopping.setUpHouseShopping()`, which reads money's Supermarket category through `finance.findDefaultCategory()`.
    - The hourly documents job, and saving a document inside its renewal window, call `tasks.createRenewalTask()`. Tasks never call documents: a document reads its task's state (`tasks.getRenewalTasks`) when it's shown (decision #93).
    - `identity.removeMember()` calls `tasks.returnOpenTasksToPool()`.
    - The Sheets export reads the money through `finance.getMonthsForExport()`, as the adult; the leave and remove actions call `google.releaseMember()` next to `notifications.releaseMember()` (spec 011).
4. Screens that combine modules (Today, the weekly digest) compose public query functions, never tables.

## The app frame

Spec 006. Every screen a member uses inside their house sits in the route group `src/app/(app)/(shell)/`. A route group adds no part to the address.

- **`layout.tsx`** (server) checks the member, reads the release switches and builds the navigation items and quick-add kinds from `navigation.ts`, the one list (its contract is `specs/006-app-shell/contracts/navigation.md`).
- **`ShellClient.tsx`** (browser) knows the current address, marks the current item, opens and closes the drawer, and closes it when the window grows past 1024 px.
- **Each screen** draws its own `TopBar` (menu on a part's main screen, Back inside a part) and `PageBody`.
- **Visitors' screens, sign-in, joining, `/new-house`, `/no-house` and guided setup** are outside the group and use `CenteredCard`: no menu, sidebar or "+".

## Requests and data access

- Screens are React Server Components where possible; changes go through **server actions** (or route handlers) that call module commands.
- Every input is validated with the module's Zod schema before anything else runs.
- A form whose server action can answer with an error sends through `sendKeepingValues` (`src/lib/send-form.ts`), so the fields keep what was typed: React empties a form sent with `action={…}` once the action is done, even after an error. Every form that has fields to type or choose uses it: tasks, events, money (expenses, income, bills, refunds, categories, stores, tags), profile, house settings, setup, members, joining, new house and the test sign-in. Forms with only a button (cancel an invite, change a role, join) have nothing to keep. A form that should start empty after a save (adding a category) empties itself then.
- Server code reads the signed-in user's session, resolves their member and house, and passes that context explicitly into module functions.
- Database access from server code uses a direct Postgres connection (Supabase transaction pooler) with the Kysely query builder and generated types. Each request runs in one transaction that first takes on the signed-in user's identity (`role authenticated` plus their JWT claims), so Row Level Security applies as a second line of defence, and module commands share that transaction when a cross-module change must commit as one. The service-role key (which bypasses RLS) is used only by scheduled jobs and the seed script, and only server-side. `supabase-js` is used for sign-in, storage and realtime.
- Migrations are backward compatible (expand, then contract), because new code and its migration go live seconds apart; a breaking change is split over two pull requests.
- The browser talks to Supabase directly in exactly two places: sign-in, and the realtime subscription to the current shopping list. Both are protected by RLS.

## Notifications: the one queue

Sending a push notification is a network call to Apple or Google that can be slow or fail, can't be part of a database transaction, must not be lost, must not fire for a change that rolled back, and sometimes must wait for quiet hours. So notifications use a queue; nothing else does.

1. A module calls `notifications.enqueue(tx, {...})` **inside its own transaction**. The row is saved if and only if the change is saved.
2. `enqueue` applies preferences and quiet hours and sets `deliver_after`. The module that changes a subject withdraws its unsent notifications when they stop applying (spec 008, R5).
3. The sender job (every minute) claims rows with `deliver_after <= now()` and `sent_at is null` (`for update skip locked`), commits, then sends them with the Web Push protocol (the `web-push` package), recording each device's result in `deliveries`, so no device gets one twice. Failed deliveries are retried with back-off; dead subscriptions are removed. A small service worker of our own (`public/sw.js`) shows them on the device and posts their buttons back to the app.
4. For speed, the action that enqueued also triggers the sender right after commit, so most notifications go out within seconds; the every-minute job is the safety net.
5. The same table is the in-app notification list.

## Scheduled jobs

Vercel Hobby only allows daily cron jobs, so Supabase Cron calls the app's job endpoints (`/api/jobs/*`), authenticated with a shared secret.

| Job | Schedule | Module |
| --- | --- | --- |
| Send queued notifications (`notifications-send`; spec 008) | Every minute | notifications |
| Due task and event reminders (`tasks-reminders`; once per reminder time, more than a day late is skipped; built in spec 008, T014, migration 0027; nothing in production while `tasks` or `notifications` is off) | Every 5 minutes | tasks |
| Unassigned tasks due within 2 days (`tasks-unassigned-soon`; once per task; built in spec 008, T011, migration 0025; nothing in production while `tasks` or `notifications` is off) | Hourly, at minute 20 | tasks |
| Bills whose payment date is today (`finance-bills-waiting`; from 09:00 house time, once per payment; built in spec 008, T010, migration 0024; nothing in production while `finance` or `notifications` is off) | Hourly, at minute 25 | finance |
| Create upcoming occurrences of repeating tasks (`tasks-occurrences`, 60 days ahead; built in spec 007, T018, migration 0019; nothing in production while `tasks` is off) | Daily, at 02:15 UTC | tasks |
| Add monthly income entries (`finance-income`; fills every missing month, so it runs hourly; built in spec 003, T015, migration 0013; nothing in production while `finance` is off) | Hourly, at minute 5 | finance |
| Renewal tasks for documents whose window has started, and due snoozes of "Renewal coming up" (`documents-renewals`; from 09:00 house time; spec 010, migration 0038; nothing in production while `documents`, `tasks` or `notifications` is off) | Hourly, at minute 35 | documents |
| Refresh the Google Sheets copies kept up to date (`google-sheets-refresh`; each once a night after 03:00 house time, up to 20 a run; spec 011, migration 0042; nothing in production while `export` or `finance` is off) | Hourly, at minute 45 | google |
| Weekly digest (phase 3) | Hourly check; sends at each house's Sunday-morning time | notifications |

Every job is idempotent: running it twice produces the same result. Locally, each job can be triggered by hand with one command (`npm run job -- <name>`).

How a call travels (spec 001, T026, decision #43):

1. A `cron.schedule` in a migration runs `select platform.call_job('<name>')` on its schedule.
2. `platform.call_job` reads `homi_app_url` and `homi_job_secret` (and, on the test project only, `homi_vercel_bypass`) from Supabase Vault and sends `POST <app>/api/jobs/<name>` with `Authorization: Bearer <secret>` through pg_net, in the background. Without those Vault values (always, locally) it sends nothing. Only the database owner can run it.
3. The endpoint (`src/app/api/jobs/[job]/route.ts` → `src/lib/jobs/handler.ts`) checks the secret in constant time (401), then finds the job in `src/lib/jobs/registry.ts` (404).
4. The runner records the start in `platform.job_runs`, runs the job in its own `withSystemTransaction` (a failure undoes the job's changes), then records the finish and `ok` or `error`. Failures are logged, redacted; the answer says only `ok` or `error`.

On the test project the address is the fixed test address, which is behind Vercel's sign-in; the call carries Vercel's Protection Bypass for Automation secret (`x-vercel-protection-bypass`). Production isn't behind the sign-in. Adding a job: a function in its module, an entry in the registry, and a `cron.schedule` line in that spec's migration. Setup: setup guide, part 4.6.

## Realtime shopping list

Writes go through server actions as everywhere else. After each change to a trip or its items, a database trigger sends a private Realtime broadcast on the topic `shopping:<house id>` carrying only the list's and trip's ids. A policy on `realtime.messages` lets only the house's active members receive it, with the same check as every household table, and Realtime's public channels are turned off. A phone showing the list, shopping mode or the home screen joins its house's channel and, on a message, reloads the screen from the server; it also reloads on waking, coming back online and rejoining. No house data travels through Realtime, and no household schema is exposed through Supabase's API (decisions #34, #68).

## Files

- Photos are resized on the device before upload (`src/lib/photos/resize.ts`: longest side 512 px for a member's photo, 1600 px for a cover; WebP, or JPEG where the browser can't make WebP; under 300 KB) to stay within the 1 GB storage and 5 GB monthly traffic limits. The `photos` bucket itself refuses anything over 300 KB or of another type.
- Files live in private buckets under `<house_id>/<module>/<id>/...`. Photos: `<house_id>/members/<member_id>/<random>.webp`, `<house_id>/house/<random>.webp`, and from spec 007 `<house_id>/tasks/<task_id>/<random>.webp` and `<house_id>/events/<event_id>/<random>.webp` (1600 px, at most 10 per task or event; the tasks module's own path functions and storage policies decide who reads and stores them, decision #74). Access rules allow only members of that house; who may upload which photo is checked by `identity.may_upload_photo` and, for tasks and events, `tasks.may_upload_photo` (the task or event must exist in that house and not be deleted). Removing a task or event photo soft-deletes its row; the file stays. Files are only ever added, never replaced or deleted.
- The app shows photos through its own address, `/photos/<path>`, which reads the file with the person's own session and lets the browser keep it privately (each upload has a new name). So pages load images only from Homi itself (content security policy `img-src 'self'`) (decision #57).
- Document files (spec 010, decision #96) live in their own private bucket, `documents` (3 MB; PDF, WebP or JPEG), at `<house_id>/documents/<document_id>/<random>.<ext>`, one current file per document; photos are made smaller on the phone first (1600 px). `documents.may_upload_file` lets an active member add one to a live document that isn't an ID document; `documents.may_read_file` lets them read only a live document's current file, so a replaced or removed file can't be opened. They're served through `/document-files/<path>` with the person's session, `nosniff` and a private cache; PDFs inline with `Content-Security-Policy: sandbox`. The request proxy leaves that address's cache and policy headers to the route (a PDF's address doesn't skip the proxy by its extension, as photos do). Like photos, they aren't in the nightly backup.
- ID documents store no file at all (product rule): a table check, the upload rule and the module each refuse one.

## Internationalisation

- Hebrew (default, RTL) and English (LTR). The `<html>` `dir` and `lang` are set on the server: before sign-in (or without a house) always Hebrew, after sign-in from the member's saved language (`src/i18n/request.ts`). Only the last-resort error screen (`src/app/global-error.tsx`), which can't know who is signed in, still uses the browser's language. Language choice is in `src/i18n/`.
- All strings live in message files per language; no hard-coded text in components.
- Layout uses logical CSS (start/end). Directional icons flip in RTL.
- Money and dates look the same in both languages (decision #31), through `src/lib/format.ts`: `formatMoney(125000)` gives `₪1,250.00` from agorot, using integer arithmetic; `formatDate(utc, houseTimeZone)` gives `02/03/2026`. Hebrew's own `Intl` style (`1,250.00 ₪`, `2.3.2026`, with hidden direction marks) is deliberately not used.
- An English word or an amount inside Hebrew text (or the reverse) is isolated so it keeps its own direction: `<bdi>` in components, `isolate()` from `src/lib/format.ts` in plain text.
- Text a person typed (names, house names, later descriptions) can be in either language, whatever the screen's language: it is shown with `Text`'s `userText` or `UserText` (direction from its own first letters), and passed into translated sentences through `isolate()`.
- Error pages (`error.tsx`, `global-error.tsx`, `not-found.tsx`) show only translated text, never the error's message.

## Environments

| Environment | App | Database | Sign-in | Data |
| --- | --- | --- | --- | --- |
| Local | `next dev` on your machine | Supabase in Docker (`supabase start`) | Email + password test users | Seed file, reset any time |
| Preview / test | Vercel preview link per pull request, plus one fixed test address that always shows the latest `main` | Supabase project "homi-test" | Email + password test users, and Google | Seed data |
| Production | Vercel production | Supabase project "homi-prod" | Google only | Real data, nightly backup |

The fixed test address is the Vercel branch address of a `test` branch (`homi-git-test-<vercel-scope>.vercel.app`). After every merge the `Sync test branch` workflow (`.github/workflows/sync-test-branch.yml`) moves `test` to the merged `main` commit, then calls the `test` branch's Vercel deploy hook, since `test` always points at a commit Vercel has just built for production and the push alone doesn't start a build (decision #42); nobody commits to it by hand. Vercel deploys it like any preview: Preview settings, the `homi-test` database, the same test logins, release switches on, and Vercel Authentication in front. It shows merged but unreleased features with test data, while real houses live on production. Because the test database is shared, it may already have a migration from an open pull request; migrations are backward compatible, so `main`'s code still works on it. Setup and checks: setup guide, part 4.5. Vercel's named environments (for example "staging") would be the alternative, but they need a paid plan (decision #41).

Test-user passwords for the preview environment are stored only in the hosting providers' secret settings and shared with the product owner privately (password manager), never in the repository.

Database changes are migrations in `supabase/migrations/`. They are applied to the test project when a pull request is opened and to production when it merges. Because work happens one task at a time, the shared test database is acceptable; if two open pull requests ever conflict, the older one is merged or rebased first. The `migrate-test` check (`.github/workflows/migrate-test.yml`) applies migrations with `supabase db push`, then seeds the test houses and logins and checks they can sign in; runs from different pull requests wait for each other. If a pull request is closed without merging after its migration reached the test project, later runs fail because the test project has a migration the code doesn't: undo that migration's changes on `homi-test`, then mark it reverted with `npx supabase migration repair --status reverted <version> --remote=<homi-test ref>`. After a merge, the `Migrate production` workflow (`.github/workflows/migrate-prod.yml`) applies the new migrations to `homi-prod`, while Vercel deploys the new code; it never seeds, which its first step checks before anything is applied. If it fails, GitHub emails whoever merged (setup guide, part 1.6); the production database keeps its previous migrations (each one runs in its own transaction), the new code is live but must still work, because migrations are backward compatible, and the run is re-run from the Actions tab once the cause is fixed.

## Testing

| Level | Tool | What it covers |
| --- | --- | --- |
| Unit | Vitest | Pure logic: bill spreading across months, rotation order, repeat rules, quiet hours, money formatting |
| Integration | Vitest + local Supabase | Module commands and queries against a real database, RLS and house isolation, soft delete, audit |
| End-to-end | Playwright (phone viewport, Hebrew and English; the app frame's tests also at 1440 × 900) | User journeys from each spec's acceptance criteria; layout and navigation at phone and computer size (decision #66) |

| Database | pgTAP (`supabase test db`) | Table conventions, RLS, the platform triggers |

CI (GitHub Actions) runs lint, type checks, all tests and a production build on every pull request. Every acceptance criterion's id starts the name of at least one automated test (or a CI step that checks it), or the criterion is a manual-only exception declared in its task with the reason (constitution IV). The `acceptance-coverage` check (`npm run check:ac`, `scripts/check-ac.ts`) fails if a criterion is neither. A spec is checked once it has a `tasks.md` (decision #53). From spec 002 on, a test's name starts with the spec number (`"002 AC-1.1 …"`), and a criterion must be tested once a ticked task covers it, every criterion once all tasks are ticked (decision #54).

## Manual review before merge

Because not every line can be reviewed, every pull request is tested by hand before merge:

1. The pull request description lists what changed, why, and a **How to test** checklist taken from the task's acceptance criteria.
2. Vercel posts a preview link. It runs against the test database with seeded users and houses.
3. The product owner signs in as a test user (or with Google), runs the checklist on a phone and ticks it off.
4. UI changes can also be checked in isolation in the component gallery at `/dev/ui` on the preview (never shown in production).
5. Merge only when CI is green and the checklist is complete.

## Backups

The repository is public, so backups never touch it (not even encrypted, and not as workflow artifacts, which any signed-in GitHub user can download from a public repository).

1. A GitHub Actions workflow (`.github/workflows/backup.yml`) runs nightly at 00:30 UTC and dumps the production database with the Supabase CLI, in three parts as Supabase's own backup guide does: roles, schema, and data (including sign-in accounts). The unencrypted dump exists only in a private temporary folder on GitHub's runner, deleted as soon as it's encrypted.
2. It packs the three parts into one file and encrypts it with [age](https://age-encryption.org) using the product owner's **public** key. The matching private key never leaves the product owner (kept in their password manager), so neither the workflow, GitHub nor Google can read a backup.
3. It uploads the encrypted file to a private folder in the product owner's Google Drive, using a credential limited to that one folder, stored as a GitHub Actions secret.
4. It deletes all but the latest 30 copies (`scripts/backup/prune.sh`); deleted copies spend 30 days in Drive's bin.
5. Nothing is written to the workflow log except step names and success or failure. A failure emails the repository owner (GitHub's standard failure notification). `scripts/check-backup.ts` fails the run if the workflow could upload or cache a build output, turn on detailed logging or hide a failure, and its last step fails if any copy was left on the runner.
6. It also runs on a pull request that changes the backup, so changes are tried on a real backup before they're merged (not for Dependabot or forks, which don't get the secrets).

**Not in the backup:** files in Supabase Storage (photos). The product owner accepted this for phase 1 (decision #57): after a restore, a member or house whose photo file is missing shows initials or no cover.

Restoring from a backup is rehearsed once before real data goes in. This is required before production launch. The [restore runbook](../runbooks/restore-backup.md) covers opening a copy, the rehearsal (`npm run backup:verify` restores it into a throwaway local Supabase database and compares every table's row count with the copy and with production) and a real restore into a new Supabase project.

## Configuration and secrets

The repository is treated as public (constitution, principle VIII).

| Where | How configuration is provided |
| --- | --- |
| Local | `.env.local` (never committed), created from `.env.example`, which lists variable names with empty values. Local Supabase keys come from `supabase start`. A setup script generates random local test-user passwords into `.env.local`. |
| Preview / test | Vercel environment variables (Preview scope) and GitHub Actions secrets |
| Production | Vercel environment variables (Production scope) and GitHub Actions secrets |

- Only values meant to be public reach the browser: the app URL, and the Supabase URL and publishable (anon) key, which are designed to be public and are safe because every table is protected by Row Level Security.
- The service-role key, job secret, Google client secrets, the Google token key, backup credentials and test passwords exist only server-side.
- **Google Drive access (spec 011):** `GOOGLE_DRIVE_CLIENT_ID` and `GOOGLE_DRIVE_CLIENT_SECRET` (the "Homi Drive" client) and `GOOGLE_TOKEN_KEY` (a different value per environment) are in Vercel. The app starts without them; the export screen then says it isn't set up. Refresh tokens are stored only encrypted with that key (decision #98).
- CI runs a secret scanner (gitleaks) on every change and its full history; GitHub secret scanning with push protection is enabled on the repository.

## Security baseline

Every change keeps the app production-ready:

- **Access:** sign-in required everywhere except the sign-in screen; house isolation enforced in server code and by RLS; least-privilege keys.
- **Input:** every server input validated with Zod; uploads checked for type and size.
- **Output:** errors shown to users are generic and translated; details go to server logs without personal data. Server code logs through `log` (`src/lib/log.ts`), never by printing values itself; `src/instrumentation.ts` logs unexpected errors and redacts everything the server prints.
- **HTTP:** HTTPS only, HSTS, a Content Security Policy, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, frame-ancestors none. All defined in `src/lib/security-headers.ts`: the policy, with a per-request nonce, is set by the request proxy, and the fixed headers by `next.config.ts`. Scripts and `<style>` tags run only with the nonce (Radix's scroll-lock style for sheets and dialogs gets it through `src/ui/style-nonce.ts`, decision #45); `style` attributes on elements are allowed (`style-src-attr`, decision #46); the browser connects only to the app and Supabase. A new outside service (images, fonts, an API) needs its address added to the policy there.
- **Sign-in:** production has Google sign-in only. Password sign-in (test logins, outside production) is limited by Homi itself: after 5 failures for one email within 15 minutes, that email is refused, even with the right password, until those failures are 15 minutes old, with the translated "too many attempts" message (`src/lib/sign-in-limit.ts`, `platform.sign_in_failures`, decision #44). Only a hash of the email is stored; unknown emails count the same, so nothing reveals who has an account. Supabase's own limits stay on as a second layer, but they count the caller's address, which is Homi's server. Sessions in secure, HTTP-only cookies.
- **Developer pages** (`/dev/*`) and test sign-in exist only outside production: in production the request proxy answers page-not-found for every `/dev/` address, each developer page checks again, the sign-in screen and its action refuse email and password, the app refuses to start with `TEST_USER_PASSWORD` set, and the seed refuses to run (AC-7.5, FR-045). Job endpoints require the job secret.
- **Dependencies:** Dependabot proposes fixes for known vulnerabilities (routine updates are made on purpose, decision #52); CI fails on known high-severity vulnerabilities. Only versions published at least 14 days ago are installed or proposed (`.npmrc` `min-release-age`, Dependabot `cooldown`).
- **Previews:** preview links require Vercel sign-in (Vercel deployment protection), so only the product owner can open them. Confirmed available on the Hobby plan when setting up. Every pull request checks this, and that the preview's settings point at the test database (`preview-protection`, `preview-environment`).
- **Branch rules:** `main` takes changes only through pull requests with every check passing and blocks force pushes; the `branch-rules` check confirms these rules are on (from going public; GitHub's free plan has no rules on private repositories).

## Release switches

`main` deploys to production on every merge, so unfinished work must be invisible there. Each feature (spec) has a release switch, off in production and on locally and in previews until the product owner approves the finished feature. Switches are rows in `platform.release_switches`, flipped by the product owner in the Supabase dashboard; they take effect on the next request with no code change or redeploy. Pages call `requireReleased(feature)` and links check `isReleased(feature)` (`src/lib/release.ts`), which answer from every switch read once per request, together with the person's membership; the steps for flipping a switch are in [docs/runbooks/release-switches.md](../runbooks/release-switches.md).

## Free-tier limits to watch

Checked 2026-11-30 against [Supabase pricing](https://supabase.com/pricing): 500 MB database, 1 GB file storage (50 MB max per file), 5 GB egress plus 5 GB cached egress per month, 50,000 monthly active users, 200 concurrent realtime connections, 2 million realtime messages per month, 500,000 Edge Function invocations, 2 active projects, pause after one week of inactivity, no automatic backups, 1-day logs.
