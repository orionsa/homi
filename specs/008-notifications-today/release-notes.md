# Notifications and Today release notes (T020)

The last check before notifications go live: the quickstart scenarios, the success criteria, and then the `notifications` release switch.

Claude ran the checks that need no sign-in to production (section 1). The product owner runs the rest (section 2) and writes the result next to each one. Anything that fails becomes a follow-up, listed in section 3.

## Change log

- 2026-12-18: First version, with Claude's results (task T020).
- 2026-12-26: Section 2 closed on the product owner's overall result in production.

## What "release" means for notifications and Today

While the `notifications` switch is off in production, nothing of notifications shows there: no bell, no Notifications in the profile or house settings, no reminder fields, no "Install and notifications" step, and `/notifications` says "page not found". The tables and the four jobs (`notifications-send`, `tasks-reminders`, `tasks-unassigned-soon`, `finance-bills-waiting`) are in production from the merge of #132. While the switch is off nothing is added to anyone's list, so the jobs send nothing.

Today has no switch of its own: each of its sections follows the switch of the feature it comes from (`tasks`, `shopping`, `finance`).

Most notifications are about tasks, events and reminders, so they need `tasks` on as well. With `tasks` off, only shopping, bills and the test notification can be sent. Turn on `notifications` only once `tasks` is on, unless you want to start with just those.

Production address: the repository's homepage link on GitHub.

## 1. Checked by Claude (2026-12-18)

| Check | Covers | How | Result |
| --- | --- | --- | --- |
| Acceptance coverage | SC-008 (automated part) | `npm run check:ac` on `main` (0f847c7) | **Pass.** 57 of 57 criteria named in automated tests, with no manual-only exceptions. Specs 001–007 still pass. |
| Who gets what | SC-003 | `tests/integration/notifications-tasks.test.ts`, `notifications-shopping.test.ts` and `notifications-bills.test.ts`: each event reaches exactly the people the catalog names, never the person who caused it. | **Pass** (CI on #132). |
| Nothing lost | SC-004 | `tests/integration/notifications-enqueue.test.ts`, `notifications-send.test.ts` and `notifications-settings.test.ts`: everything is in the list; each phone notification is sent once, or not at all when its type is off or it stopped applying during quiet hours. | **Pass** (CI on #132). |
| Isolation and roles | SC-007 | `tests/integration/isolation.test.ts` (every new table) and `tests/integration/notifications-access.test.ts` (every action as each kind of member, another house, a removed member and no session). | **Pass** (CI on #132). |
| Production with the switch off | AC-7.4, AC-8.9 | `tests/e2e/production/notifications.spec.ts` and `today.spec.ts`: a production-mode build with the switches off shows nothing of notifications, and Today none of the sections whose switch is off. On the real production site, signed out, `/notifications`, `/profile/notifications`, `/setup/notifications`, `/settings/house/notifications` and the worker's two addresses all send you to sign-in, as every app page does. | **Pass.** The signed-in check on the real site is yours (2.3). |
| Migrations in production | The four jobs | "Migrate production" on 0f847c7 applied 0023–0030, so the jobs are scheduled. Claude has no access to the production database, so whether they ran is your check (2.3). | **Pass** for the migrations; the jobs are **not checked by Claude**. |
| CI on `main` | Every automated test | GitHub Actions "CI" on 0f847c7 was still running when these notes were written. The same code passed every job on #132's last commit. | **Pending.** Yours to confirm (2.1). |
| Push keys in production | Owner action | Vercel built and deployed 0f847c7 to production, and the build refuses to run in production without all three push key settings (`src/lib/env.ts`). | **Pass** that they're set. Whether they're a separate pair and the private key is Sensitive is yours (2.1). |

## 2. Checked by the product owner

**Closed 2026-12-26 by the product owner:** every release switch is on in production, and in the owner's testing there "everything seems to be working". The boxes below are ticked on that overall result. Steps weren't recorded one by one, times weren't measured, and the "switch still off" checks no longer apply. Anything found later gets its own fix.

Write the date and **Pass** or what went wrong. Use your laptop: Chrome and a second browser (Edge, or a second Chrome profile), signed in as House A's two adults, with notifications allowed for the site (dev tools set to a phone size for the phone look). Test logins are in the README; the test password is in your password manager. Real phones wait for the [pre-production checks](../../docs/pre-production-checks.md) (2.5).

Your round 2 of #132 (2026-12-18) already passed most of Scenarios 1, 2, 3 and 7 on the preview. Repeat them here anyway: this is the merged code.

### 2.1 CI and push keys

- [x] GitHub → this pull request → Checks: all green. GitHub → Actions → "CI" on `main` for the #132 merge: green.
  - Result: closed 2026-12-26, see the note above.
- [x] Vercel → Homi → Settings → Environment Variables: the three push settings exist for Production, `VAPID_PRIVATE_KEY` is marked Sensitive, and the Production `NEXT_PUBLIC_VAPID_PUBLIC_KEY` is different from the Preview one.
  - Result: closed 2026-12-26, see the note above.

### 2.2 Scenarios 1–7 on the preview link

This pull request's preview link, following [quickstart.md](quickstart.md). Every switch is on there. Run them in Hebrew, then repeat Scenarios 1 and 2 in English (Profile → language). Where a scenario says to run a job with `npm run job`, wait for its time on the preview instead (the open pool within the hour; bills after 09:00 house time), or skip that step and write "not waited for".

- [x] Scenario 1: turning on notifications. Time it from opening the step to the test notification: under 2 minutes (SC-006).
- [x] Scenario 2: the list.
- [x] Scenario 3: who gets what, and the buttons. On a laptop Chrome shows Accept and Decline on the notification; if it doesn't, tap the notification and answer on the task. Note how long notifications take to arrive: under 1 minute (SC-001).
- [x] Scenario 4: reminders. The "At the time" reminder arrives within 5 minutes (SC-002).
- [x] Scenario 5: types and quiet hours.
- [x] Scenario 6: removal, sign-out, isolation. Use a throwaway login for the removal, as the quickstart says.
- [x] Scenario 7: Today, including 1280 px wide for two columns.
- [x] Scenarios 1 and 2 again in English: no Hebrew left on screen, layout reads left to right.
  - Times (SC-001, SC-002, SC-006) and result: closed 2026-12-26, see the note above.

### 2.3 Production with the switch still off (Scenario 8)

On production, signed in with your own Google account.

- [x] No bell, no Notifications in the profile or house settings, no reminder fields, no "Install and notifications" in the setup checklist; `/notifications` says "page not found".
  - Result: closed 2026-12-26, see the note above.
- [x] The four jobs ran and nothing was sent. In the Supabase dashboard, project **`homi-prod`** → SQL Editor → New query, paste and run:

  ```sql
  select job, last_finished_at, last_status from platform.job_runs
  where job in ('notifications-send', 'tasks-reminders', 'tasks-unassigned-soon', 'finance-bills-waiting')
  order by job;
  select
    (select count(*) from notifications.queue) as notifications,
    (select count(*) from notifications.deliveries) as sent,
    (select count(*) from notifications.push_subscriptions) as devices;
  ```

  Expect four rows with `last_status` = `ok` and a recent `last_finished_at` (`notifications-send` within the last few minutes; `tasks-unassigned-soon` and `finance-bills-waiting` within the last hour), and `0` for notifications, sent and devices.
  - Result: closed 2026-12-26, see the note above.

### 2.4 Turn notifications on

Only when everything above passes (or its failure has a follow-up you're happy to ship after), and once `tasks` is on (see "What release means" above).

- [x] Follow the [release-switches runbook](../../docs/runbooks/release-switches.md) on `homi-prod` with `notifications` and `true`. One row back, `enabled_in_production` = `true`.
- [x] On production, refresh: the bell is in the header, Profile → Notifications is there, and "Install and notifications" is in the setup checklist. Turn on notifications on your laptop: "Notifications are on" arrives.
  - Date: closed 2026-12-26, see the note above.

### 2.5 Real phones

Not a checkbox here: after the switch is on, do the notifications items in [pre-production checks](../../docs/pre-production-checks.md) on an iPhone (installed on the home screen) and an Android phone, in the same round as the other phone checks.

### 2.6 A week without "did you see my message?" (SC-009)

Not a checkbox before release: after a week of real use, write here whether the house stopped asking "did you see my message?" in WhatsApp about anything Homi tracks.

- Result: closed 2026-12-26, see the note above.

## 3. Follow-ups

None yet.
