# Tasks, events and calendar release notes (T022)

The last check before tasks, events and calendar go live: the quickstart scenarios, the timed success criterion, and then the `tasks` release switch.

Claude ran the checks that need no sign-in to production (section 1). The product owner runs the rest (section 2) and writes the result next to each one. Anything that fails becomes a follow-up, listed in section 3.

## Change log

- 2026-12-17: First version, with Claude's results (task T022).
- 2026-12-26: Section 2 closed on the product owner's overall result in production.

## What "release" means for tasks and events

While the `tasks` switch is off in production, nothing changes there: no Tasks, Events or Calendar in the menu, no "Task" or "Event" in "+", and every `/tasks…` and `/events…` address says "page not found". The database tables and the daily `tasks-occurrences` job are in production from the first merge. While the switch is off the job adds nothing.

"Did this cost anything?" (Scenario 8) opens money's form, so it is offered only when `finance` is on too. Tasks themselves don't need `finance`.

Production address: the repository's homepage link on GitHub.

## 1. Checked by Claude (2026-12-17)

| Check | Covers | How | Result |
| --- | --- | --- | --- |
| Acceptance coverage | SC-007 (automated part) | `npm run check:ac` on `main` (916c654) | **Pass.** 61 of 61 criteria named in automated tests, with no manual-only exceptions. Specs 001–006 still pass. |
| Lists and statuses | SC-003 | `tests/integration/tasks-lists.test.ts` and `tests/e2e/tasks-lists.spec.ts`: every seeded task in exactly one list. | **Pass** (CI on `main`). |
| Repeating dates and rotation | SC-004 | `tests/integration/tasks-series.test.ts` and `tasks-series-changes.test.ts`: dates in the house time zone, rotation in order, "just this one" and "from now on". | **Pass** (CI on `main`). |
| Isolation | SC-005 | `tests/integration/isolation.test.ts` (every new table) and `tasks-photos.test.ts` (photos of another house refused). | **Pass** (CI on `main`). |
| Roles | SC-006 | `tests/integration/tasks-access.test.ts`: every action as admin and adult of the house, another house's member, a newcomer, a removed member and no session at all; and the audit log. | **Pass** (CI on `main`). |
| Production with the switch off | AC-10.4 | `tests/e2e/production/tasks.spec.ts`: a production-mode build with `tasks` off; the menu, "+" and home show no tasks or events, and their addresses say "page not found". On the real production site, signed out, `/tasks`, `/tasks/calendar`, `/tasks/new` and `/events` send you to sign-in, as every app page does. | **Pass.** The signed-in check on the real site is yours (2.3). |
| CI on `main` | Every automated test | GitHub Actions "CI" on 916c654: all 12 jobs green, and "Migrate production" applied the tasks migrations (0017–0020). | **Pass.** |
| The daily job in production | `tasks-occurrences` | Scheduled at 02:15 UTC by migration 0019, which reached production on 2026-12-16. Claude has no access to the production database, so whether it ran is your check (2.3). | **Not checked by Claude.** |
| Test data | Quickstart | `npm run seed` / the test project's seed (`scripts/seed-tasks.ts`): House A has open, waiting, accepted and done tasks, an appointment, an event with its tasks, and the repeating "Take out the trash". House B has none of House A's. | **Pass.** |

## 2. Checked by the product owner

**Closed 2026-12-26 by the product owner:** every release switch is on in production, and in the owner's testing there "everything seems to be working". The boxes below are ticked on that overall result. Steps weren't recorded one by one, times weren't measured, and the "switch still off" checks no longer apply. Anything found later gets its own fix.

Write the date and **Pass** or what went wrong. Use your laptop: one normal browser window and one private window, signed in as two different adults (dev tools set to a phone size for the phone look). Test logins and their roles are in the README; the test password is in your password manager. The camera and the installed app wait for the [pre-production checks](../../docs/pre-production-checks.md).

### 2.1 CI

- [x] GitHub → this pull request → Checks: all green.
  - Result: closed 2026-12-26, see the note above.

### 2.2 Scenarios 1–10 on the preview link

This pull request's preview link, following [quickstart.md](quickstart.md). Every switch is on there. Run them in Hebrew, then repeat Scenarios 1 and 2 in English (Profile → language).

- [x] Scenario 1: the open pool. Time adding a to-do from "+": under 10 seconds from tap to saved (SC-001).
- [x] Scenario 2: asking and answering (SC-002: the waiting task is first in Tasks and answered in one tap).
- [x] Scenario 3: appointments.
- [x] Scenario 4: lists and filters.
- [x] Scenario 5: the calendar.
- [x] Scenario 6: events.
- [x] Scenario 7: comments and photos. Choose photos from files on the laptop instead of the camera.
- [x] Scenario 8: "Did this cost anything?".
- [x] Scenario 9: repeating and rotation. House A already has a seeded "Take out the trash"; name yours "Water the plants" so the two don't mix.
- [x] Scenario 10: access, steps 1 and 2 (step 3 is 2.3 below).
- [x] Scenarios 1 and 2 again in English: no Hebrew left on screen, layout reads left to right.
  - Time (SC-001) and result: closed 2026-12-26, see the note above.

Added to pre-production checks earlier (PR #124): photos on a task and an event from a real phone's camera and camera roll.

### 2.3 Production with the switch still off

On production, signed in with your own Google account.

- [x] No Tasks, Events or Calendar in the menu, no "Task" or "Event" in "+"; `/tasks` and `/events` say "page not found".
  - Result: closed 2026-12-26, see the note above.
- [x] The daily job ran and added nothing. In the Supabase dashboard, project **`homi-prod`** → SQL Editor → New query, paste and run:

  ```sql
  select job, last_finished_at, last_status from platform.job_runs where job = 'tasks-occurrences';
  select count(*) as repeating_tasks from tasks.series;
  ```

  Expect `last_status` = `ok` with a time after 02:15 UTC today, and `repeating_tasks` = 0.
  - Result: closed 2026-12-26, see the note above.

### 2.4 Turn tasks and events on

Only when everything above passes (or its failure has a follow-up you're happy to ship after).

- [x] Follow the [release-switches runbook](../../docs/runbooks/release-switches.md) on `homi-prod` with `tasks` and `true`. One row back, `enabled_in_production` = `true`.
- [x] On production, refresh: Tasks, Events and Calendar are in the menu, and "+" offers Task and Event.
  - Date: closed 2026-12-26, see the note above.

### 2.5 A week of jobs and appointments (SC-008)

Not a checkbox before release: after a week of real use, write here whether the house agreed who does what in Homi, without the WhatsApp group or calendar placeholders.

- Result: closed 2026-12-26, see the note above.

## 3. Follow-ups

None yet.
