# Homi

One app where a household manages its tasks, events, shopping and money. Mobile-first web app, free to run.

> Status: the foundation (spec 001) is built: project setup, checks, sign-in, languages, shared building blocks, home-screen install and backups. It's released to production once the product owner has checked it (task T039). No household features yet.

## Where things are

| What | Where |
| --- | --- |
| Product: what the app does and why | [docs/product/00-overview.md](docs/product/00-overview.md) and one document per domain |
| Architecture: how it's built | [docs/architecture/architecture.md](docs/architecture/architecture.md) |
| Data model | [docs/architecture/data-model.md](docs/architecture/data-model.md) |
| Decisions and their reasons | [docs/architecture/decisions.md](docs/architecture/decisions.md) |
| UI component library | [docs/architecture/ui-components.md](docs/architecture/ui-components.md) |
| Project rules (constitution) | [.specify/memory/constitution.md](.specify/memory/constitution.md) |
| Runbooks: account setup, release switches, restoring a backup, a leaked secret | [docs/runbooks/](docs/runbooks/) |
| Feature specs, plans and tasks | `specs/<number>-<feature>/` |
| Our changes to Spec Kit (and what to do after upgrading it) | [.specify/customizations/README.md](.specify/customizations/README.md) |

## How work happens

Spec-driven, with [Spec Kit](https://github.com/github/spec-kit) 1.4.5:

1. `/speckit-specify` — the feature spec: user stories and acceptance criteria. Product owner approves.
2. `/speckit-plan` — the technical plan, checked against the constitution. Product owner approves.
3. `/speckit-tasks` — small tasks, each with blockers, acceptance criteria, tests and manual test steps.
4. `/speckit-implement` — one task per pull request; or `/batch-tasks` — the next ready tasks together in one pull request (up to about 40 manual checks), when you want to test several at once.
5. Review: CI green, then the product owner runs the pull request's "How to test" checklist on the Vercel preview link before merging.

Spec 005 (shopping lists) trialled phase branches, with Claude merging tasks into a branch and the product owner testing the whole phase once. The trial ended with spec 005 and isn't kept (decision #72): every pull request goes into `main` and is tested by the product owner, one task or one batch at a time.

## Stack

Next.js (React, TypeScript) on Vercel · Supabase (Postgres, Google sign-in, storage, realtime, cron) · Tailwind + shadcn/ui · Zod · Vitest · Playwright. All on free tiers.

## Local development

Requirements: Node 24 and Docker Desktop (for the local database). The Supabase CLI comes with `npm install`; there's nothing else to install. Optional: gitleaks (`brew install gitleaks`) to run the secret scan before you push; without it `npm run check` skips that one step, and the `secrets` check on every pull request runs it anyway.

```bash
npm install
```

With Docker Desktop open, set everything up in one go:

```bash
npm run setup:local
```

It starts local Supabase, writes `.env.local` (local addresses and keys, plus a generated test password and job secret; never committed), applies the migrations and creates the test data. Running it again is safe: it keeps your password. Then:

```bash
npm run dev
```

Open http://localhost:3000 and sign in with a test login below. The password is `TEST_USER_PASSWORD` in your `.env.local`. To see the app at phone size, use your browser's device mode.

### Test houses and logins

Created by `npm run setup:local` (and by `npm run seed`), locally and on the test project only, never in production. On the test project the `migrate-test` check seeds them on every pull request. Every login's password is the `TEST_USER_PASSWORD` setting (in `.env.local` locally; in your password manager for previews).

| House | Member | Role | Login |
| --- | --- | --- | --- |
| Test House A | Admin A | admin | `admin.a@example.com` |
| Test House A | Adult A | adult | `adult.a@example.com` |
| Test House A | Kid A | kid | none (kids don't sign in) |
| Test House B | Admin B | admin | `admin.b@example.com` |
| none | No-House User (may create a house) | — | `nohouse@example.com` |
| none | Not-Allowed User (may only join) | — | `notallowed@example.com` |

`npm run db:reset` wipes the local database back to the migrations plus this test data.

**Money (spec 003).** Test House A also gets a month of made-up money around the current month (Israel time): last month's and this month's expenses (one next month), a refund on last month's flight, the tag "Greece 2026", a fixed monthly mortgage (last month paid, this month expected), a variable electricity bill every 2 months (one real bill, now estimated) and three monthly incomes. The totals it gives are written out in `scripts/seed-money.ts`. Each seed run rebuilds exactly this; money added by hand that isn't linked to these bills or incomes stays. Test House B has only the default categories.

**Shopping (spec 005).** Test House A also gets made-up shopping: 15 regular items on Supermarket and a current list of 8 (3 in the cart), a "Pharmacy" list, two finished Supermarket trips (last month and this month) and a finished quick list. The finished trips are the money seed's "Weekly shop" and "Pharmacy" expenses, so money's totals don't change. Each seed run rebuilds the seed's own finished trips, quick list and Supermarket items, replacing items of the same names on Supermarket's current list. What you did by hand stays: your trips (with their expenses), stores and lists; a store or regular item you made with a seeded name is used as it is, and the Pharmacy list is made only once. Test House B has only its Supermarket list.

**Budgets and history (spec 009).** Test House A also gets budgets (Supermarket past 80% this month, Food out over its budget, changed from ₪800 to ₪1,000 three months ago, Bills with the electricity estimate in it, and a budget on Subscriptions, which the seed hides), a yearly car insurance and an every-2-months water bill due in the next 3 months, a year of made-up history before last month (supermarket shops at the seeded stores, food out, fuel, the mortgage and two salaries), a winter coat bought in February with part of it refunded in April, the tag "Home office" and the archived tag "Birthday 2025". This month gains a "Family dinner" (Food out, ₪1,050), so this month's totals are higher than the ones written in `scripts/seed-money.ts`; the details are in `scripts/seed-budgets.ts`. Each seed run rebuilds exactly this; a budget you set for one of the seeded categories in one of the seeded months is replaced. Test House B gets none.

**Tasks and events (spec 007).** Test House A also gets made-up tasks: to-dos in every status (open, waiting for Adult A, accepted, done and cancelled), four appointments over the next two weeks, a time-slot event, an all-day event and a three-day visit with both adults and a guest, and "Take out the trash" every Sunday and Wednesday, taking turns between Admin A and Adult A. The done "Fix the kitchen tap" is the money seed's "Plumber" expense, so money's totals don't change. Each seed run puts the seeded tasks and events back as described (undeleted, in their status) and adds the trash's new dates; what you added by hand stays. Test House B gets no tasks or events.

**Documents (spec 010).** Test House A also gets made-up documents in every renewal state: Admin A's "Passport" (renew soon, taken by Adult A), "Home insurance" (renew soon, in the open pool, with Adult A's "Remind me tomorrow"), the "Family car"'s "Car insurance" (later, linked to the yearly car insurance bill, with a small example PDF), the "Family car"'s "Car test" (expired), "Fridge warranty" (its renewal done with no new date, with an example photo), Adult A's "Driving licence" (its renewal cancelled by Admin A) and "Kid A's passport" (later). Dates are counted from today. The two files are generated by `scripts/seed-documents.ts` (the photo is `scripts/seed-files/example-photo.jpg`) and stored in the `documents` bucket. Each seed run puts these documents, their renewal tasks and the snooze back as described; what you added by hand stays. So a renewal task you made again ("Create the renewal task again" on Driving licence) stays in Tasks, while Driving licence is back to "Renewal cancelled"; cancel or delete that task if it's in the way. Test House B gets one document, "Home insurance".

### Local database

Local Supabase (database, sign-in, storage) runs in Docker. With Docker Desktop open:

```bash
npm run db:start
```

The first start downloads Supabase's images and takes a few minutes. `npm run db:stop` stops it (your local data is kept). After adding or changing a migration, `npm run db:types` regenerates the database types in `src/lib/db/types.ts`.

Integration tests run against this local database (never a hosted one):

```bash
npm run test:integration
```

`npm run test:db` runs the database's own tests (pgTAP, in `supabase/tests/`) against the same local database.

End-to-end tests build the app and run it on port 3100, then test it at phone size (an iPhone-size and an Android-size screen), each in Hebrew and English. The app frame's tests (`tests/e2e/shell/`: navigation, layouts, feedback) also run at computer size, 1440 × 900 (`desktop-he`, `desktop-en`). They also build a production-mode copy on port 3101 to check that production hides test sign-in and developer pages (`production-mode`), and then turn the `look` switch on and off there (`production-look`). A new page needs an address in `tests/e2e/look/addresses.ts`, or the walk through every screen fails. They need local Supabase running with the test data, and the app's settings in `.env.local` (both from `npm run setup:local`). The first time, download the browser engines:

```bash
npx playwright install chromium webkit
```

```bash
npm run test:e2e
```

To run only the Android-size and computer-size tests, add `-- --project=phone-android-he --project=phone-android-en --project=desktop-he --project=desktop-en`. (On macOS 26.0, Playwright's WebKit, used for the iPhone-size tests, crashes when it opens a page; CI runs them on Linux.)

None of these are part of `npm run check`, because they need Docker. Every pull request runs them in the `db-and-integration` and `e2e` checks. CI splits the end-to-end tests into 4 parts that run at the same time (`e2e (part 1 of 4)` and so on); to run one part locally, add `-- --shard=1/4`.

Home-screen icons: the PNG files in `public/icons/` and `src/app/apple-icon.png` are made from the logo drawings in `docs/brand/`. After changing the logo, run `npm run icons` (it uses the Playwright browser, so run `npx playwright install` first) and commit the new files.

Configuration comes only from the private `.env.local` file, which is never committed. If a setting is missing, the app stops and lists what's missing.

Checks: `npm run check` runs everything CI runs: secret scan, dependency audit, privileged-key check, formatting, lint, module boundaries, acceptance coverage, types, unit tests, security tests and build. Each also runs on its own: `npm run check:secrets`, `npm run check:audit`, `npm run check:privileged-key`, `npm run format:check`, `npm run lint`, `npm run check:boundaries`, `npm run check:ac`, `npm run typecheck`, `npm run test:unit`, `npm run test:security`.

Acceptance coverage (`npm run check:ac`): every acceptance criterion in a spec (`AC-x.y`) must start the name of at least one automated test, or be a manual-only exception that its task declares with the reason (constitution IV). It lists any criterion that's neither, and fails. A spec is checked once it has a `tasks.md`; before that nothing of it is built. From spec 002 on, start the test's name with the spec number (`"002 AC-1.1 …"`); a bare id counts for spec 001. A criterion must be tested once a ticked task lists it under **Covers**; the others are listed as "not built yet".

Every pull request runs these checks on GitHub, plus a **Manual test checklist** check that stays red until every box in the pull request's "How to test" section is ticked. Checks that need a real phone or the installed app aren't in "How to test": they are collected in [docs/pre-production-checks.md](docs/pre-production-checks.md) and done in one round on production. `migrate-test` applies the pull request's migrations to the test project, seeds it and checks every test login can sign in, so the preview has the same database structure as the code. Three more run only on GitHub, because they read Vercel's and GitHub's settings: `preview-environment` (the preview uses the test database), `preview-protection` (the preview refuses visitors not signed in to Vercel; it waits for the preview to finish building) and `branch-rules` (`main` accepts only reviewed pull requests; skipped with a note while the repository is private).

After each merge, the **Migrate production** workflow applies new migrations to the production database (never the test data). If it fails, GitHub emails whoever merged; fix the cause and re-run it from the Actions tab.

### Component gallery

`/dev/ui` shows every shared UI component in each state, locally (http://localhost:3000/dev/ui) and on preview links, never in production. Its switches change the language, theme and look for the whole page; they're in the address (for example `/dev/ui?lang=en&theme=dark&look=night`), so a link to any combination can be shared. `look=current` is today's design, with its accent palettes (`&palette=rose`). It works without signing in.

Until today's design is removed (spec 012, T015), local runs and previews show the new look everywhere. The gallery's **Show today's design on this preview** switches the whole site back to today's design in your browser, and **Show the new look** undoes it. Production shows today's design until the `look` switch is on. The browser tests run half in each design (`playwright.config.ts`).

### Release switches

Every merge goes to production, so an unfinished feature is hidden there by its release switch, a row in `platform.release_switches`. Locally and on previews every feature is on. Turning a finished feature on (or off again) in production takes one SQL statement and no redeploy: [release switches runbook](docs/runbooks/release-switches.md).

### Backups

Every night at 00:30 UTC the **Backup** workflow copies the production database, encrypts it with the product owner's public key and saves it in their Google Drive (folder `homi-backups`), keeping the newest 30 copies. Nothing is kept on GitHub, and the log shows only step names. If it fails, GitHub emails the product owner. To take a backup now: **Actions → Backup → Run workflow**. It also runs on a pull request that changes the backup. Setup: [setup guide, part 6](docs/runbooks/accounts-setup.md#6-backups). Only the owner's private key can read a copy. Opening a copy, checking it restores completely (`npm run backup:verify -- <folder>`, which restores it into a throwaway local database and compares row counts) and a real restore: [restore runbook](docs/runbooks/restore-backup.md).

### Scheduled jobs

Jobs run on a timer: Supabase Cron calls the app's job endpoint (`POST /api/jobs/<name>`) with the job secret. `heartbeat` (every hour) records that the chain works in `platform.job_runs`; `finance-income`, `tasks-occurrences`, `notifications-send` (every minute: sends due phone notifications) `finance-bills-waiting` (hourly: "bill waiting" from 09:00 on a payment date) `tasks-unassigned-soon` (hourly: "nobody has taken" for open tasks due within 2 days) `tasks-reminders` (every 5 minutes: task and event reminders), `documents-renewals` (hourly: documents' renewal tasks and "Renewal coming up" from 09:00) `google-sheets-refresh` (hourly: the Google spreadsheets kept up to date, once a night from 03:00) and `google-calendar-sync` (every 5 minutes: connected Google calendars, and removing those of people who stopped) do their feature's work. To stay inside Vercel's free plan, the timer calls the app for `notifications-send`, `tasks-reminders` and `google-calendar-sync` only when the database finds something for them to do, and on the test project jobs run less often (every 15 minutes, or every 6 hours for the hourly ones; [architecture, "Calling the app only when needed"](docs/architecture/architecture.md#calling-the-app-only-when-needed)). Locally nothing calls them on a timer; to run one by hand, with the app running (`npm run dev`):

```bash
npm run job -- heartbeat
```

It prints `heartbeat: done.`, or what went wrong. On the test project and production, the timer needs a one-time setting in each Supabase project (setup guide, part 4.6); `platform.job_runs` in the Supabase dashboard shows when each job last ran. To run one there by hand, open the Supabase SQL editor for that project and run `select platform.call_job('heartbeat');`.

### Push keys

Phone notifications are signed with a push key pair, one per environment. `npm run vapid-keys` prints a new pair and saves nothing; [docs/runbooks/push-keys.md](docs/runbooks/push-keys.md) says where each pair goes. Locally they're optional: without them the app prints a warning and sends no phone notifications.

### Google Sheets and Google Calendar, without Google

Locally, Homi talks to a fake Google, so the export and Calendar sync can be tried without a Google account and nothing reaches a real Drive or calendar. Start it in its own terminal, next to `npm run dev`:

```bash
npm run fake:google
```

Its page, http://127.0.0.1:3010, shows the spreadsheets Homi made with their tabs, and the calendars with their entries. Its buttons do what a person can do in Google (change or delete an entry, delete a calendar, withdraw Homi's access), and make it answer as busy, failing or slow, or do the work and lose the answer. It forgets everything when it stops.

A spreadsheet kept up to date is refreshed once a night. To see it without waiting, with the app and the fake Google running, make every kept spreadsheet on this computer due again and run the job:

```bash
npm run google:next-night
npm run job -- google-sheets-refresh
```

The first command only ever works on the local database. Between midnight and 03:00 the job still waits for 03:00, as it would for real.

Connected Google calendars follow each change within seconds. What was missed, for example while the fake Google answered as failing, is sent by the job, which nothing calls on a timer locally:

```bash
npm run job -- google-calendar-sync
```

Three things about Google Calendar can only be checked with the real one. With real Google set up locally ([setup guide, 9.7](docs/runbooks/accounts-setup.md#97-trying-real-google-on-your-own-computer-optional)), and both Google Sheets and Google Calendar connected by the same adult in the local app, run:

```bash
npm run google:check-calendar
```

It makes a calendar called "Homi check", asks you to delete things in it by hand, and prints three answers. It never touches another calendar, removes its own at the end, and prints no address, id or token.

If your `.env.local` is older than this, run `npm run setup:local` once to add its settings. The real Google settings are in the [setup guide, part 9](docs/runbooks/accounts-setup.md#9-google-sheets-export).

### The assistant, without Telegram or an AI

Locally, Homi talks to a fake Telegram and a fake AI, so the assistant can be tried without a bot, a key or a phone. Run `npm run setup:local` once if your `.env.local` is older than this, then start both fakes in their own terminal, next to `npm run dev`:

```bash
npm run fake:telegram
```

Its page, http://127.0.0.1:3011, is a chat with the bot. Turn the assistant on in House settings, tap Connect Telegram in Profile, and paste the link's address into the chat. The fake AI understands the example messages the page suggests, and nothing else.

With real keys in `.env.local` ([assistant runbook](docs/runbooks/assistant.md)):

```bash
npm run assistant:check
```

sends about 50 made-up messages to the AI in your settings and prints how many it read right. `npm run telegram:connect -- https://<address>` points the bot at an address, and `npm run telegram:stop` makes Telegram stop calling Homi.

### Fixed test address

Besides each pull request's preview link, there's one test address that never changes and always shows the latest `main`, with test data: `https://homi-git-test-<your-vercel-scope>.vercel.app`. Use it to try merged features that aren't released yet. After each merge the **Sync test branch** workflow moves the `test` branch to `main` and asks Vercel to build it through a deploy hook; Vercel deploys it as a preview on the test database, behind the same Vercel sign-in. Nobody commits to `test` by hand. Setup and checks: [setup guide, part 4.5](docs/runbooks/accounts-setup.md#45-fixed-test-address).

### Measuring speed

The app's speed targets are in [ui-ux.md](docs/product/ui-ux.md#speed-targets). To measure the fixed test address from your computer, add three settings to `.env.local` (never commit them): `MEASURE_BASE_URL` (the test address), `MEASURE_USER_PASSWORD` (the test logins' password there) and `VERCEL_AUTOMATION_BYPASS_SECRET` (Vercel → the test project → Settings → Deployment Protection → Protection Bypass for Automation). Then:

```bash
npm run measure:speed
```

It signs in as Admin A, opens the main screens 10 times each (Money's dashboard twice: this month and a month a year back) and saves the profile's name 10 times (putting it back), then prints a table to paste into a pull request: per step, the time 9 of 10 tries beat and the slowest. It refuses production and never prints a setting's value. The app's server region is Dublin (`vercel.json`), next to the database.

### Dependency updates

Dependabot opens a pull request only when a security fix is published for a package we use; routine updates are off (decision #52). We update dependencies on purpose instead, in a pull request of our own: `npm outdated` lists what's behind. npm (`.npmrc`) installs only versions published at least 14 days ago, so a malicious release has time to be discovered and pulled before it reaches us. Dependabot's descriptions have no "How to test" section, so the checklist check stays red. Before merging one: let the checks pass, open the preview link, try the main screens, then edit the description and add:

```markdown
## How to test

- [x] Checks pass and the preview link works
```

## Security

This repository is public. It contains no secrets: no passwords (not even for test users), keys or tokens. If you find one, treat it as leaked and report it to the maintainer; the steps are in [docs/runbooks/leaked-secret.md](docs/runbooks/leaked-secret.md). See the security baseline in [docs/architecture/architecture.md](docs/architecture/architecture.md#security-baseline).
