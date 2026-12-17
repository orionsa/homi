# Implementation Plan: Notifications and Today

**Branch**: `claude/amazing-hypatia-yq2tzq` (planning); then each task or batch into `main` | **Date**: 2026-12-16 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/008-notifications-today/spec.md` (approved and merged 2026-12-16, PR #126, with every "default assumed" point accepted)

## Summary

Homi starts telling people things, and Today shows what needs them. This spec adds:
- phone notifications on the installed app and in a computer's browser;
- the in-app list behind a bell;
- the catalog (asked, answered, reminders, nobody has taken, comments, going shopping, bills waiting), with buttons on the notification;
- per-person on/off and quiet hours;
- the install step;
- Today's sections.

**How:** a new `notifications` module and schema, as architecture.md already sketched (one queue that is also the list).

- **Saved first, sent after.** Tasks, shopping and finance call `notifications.enqueue` inside their own transaction. The notification exists only if the change saved. It's sent after the commit: at once for the person who caused it, and by an every-minute job as the safety net (R4).
- **Sending uses the Web Push standard** with the `web-push` package, the one new dependency (R3). A small service worker of our own shows notifications and handles their buttons (R2, R7).
- **One device never gets a notification twice:** results are recorded per device (R4). Things that stop applying before they're sent, such as a task someone else took during your quiet hours, are withdrawn by the module that changed them (R5).
- **Only you see your notifications,** even inside your house: an extra rule on every table and on the audit log (R10).
- **Reminders** are stored as a time on each task and event and sent by a five-minute job (R9).
- **Behind a new `notifications` release switch** (R15). Today's new sections follow the tasks, shopping and finance switches.

Decisions and their reasons: [research.md](research.md). Tables and rules: [data-model.md](data-model.md). Addresses: [contracts/routes.md](contracts/routes.md). Module functions: [contracts/notifications-module.md](contracts/notifications-module.md). Manual validation: [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node 24, SQL (Postgres 17 on Supabase), plus one plain JavaScript service worker

**Primary Dependencies**: unchanged (Next.js 16, React 19, Kysely + `postgres`, @supabase/ssr, next-intl 4, Tailwind 4 + shadcn/ui, Zod 4), plus **`web-push` 4.0.0**, pinned, server only (R3)

**Storage**: Supabase Postgres:
- new schema `notifications` (5 household tables with a per-person rule);
- `tasks`: reminder columns and `house_defaults`;
- `identity`: one new setup step;
- `platform`: one new audit-log policy;
- four Supabase Cron jobs.

**Testing**: Vitest (unit, integration with a fake push service), pgTAP, Playwright (phone profiles × he/en, desktop for Today), with Chromium's notification permission granted. Test names start with `008 AC-x.y`. Real phones: docs/pre-production-checks.md.

**Target Platform**:
- iPhone (iOS 16.4+, notifications only from the home-screen app);
- Android Chrome, installed or in the browser;
- desktop Chrome, Edge and Firefox (Safari on Mac works too).

**Project Type**: web application (single Next.js app, modular monolith)

**Performance Goals**:
- SC-001: a notification from an action arrives within 1 minute, 9 times out of 10;
- SC-002: a reminder within 5 minutes;
- the bell adds one indexed count per page; Today stays under spec 006's 1-second target.

**Constraints**:
- free tiers (Supabase Cron every minute; Vercel Hobby functions);
- no secret in the repository (the VAPID keys live in Vercel and `.env.local`);
- backward-compatible migrations;
- `main` releasable after every merge.

**Scale/Scope**: 2–3 houses, a few dozen notifications a day per house. About 6 new screens or sections, 5 new tables, 1 new component (`NotificationBell`), 4 jobs.

## Constitution Check

*GATE: must pass before Phase 0 research. Re-checked after Phase 1 design.* (Constitution 3.0.0.)

| Principle | How this plan complies | Status |
| --- | --- | --- |
| I. Product documents are the source of truth | Behaviour traces to notifications.md, ui-ux.md (Today), tasks.md, events.md and houses-and-members.md as amended by spec 008. The defaults you accepted are written into them in this PR, with change-log lines. Points the spec leaves open are flagged below. | Pass |
| II. Module boundaries | Everything new is in `src/modules/notifications` and its schema. Tasks, shopping and finance call `notifications.enqueue` and `withdraw` through its index, inside their transaction (architecture.md). Notifications calls only identity, so there's no cycle. The app layer joins modules for the list's buttons, the action route and Today (R1, R5). The one queue is the constitution's one allowed queue. | Pass |
| III. Data safety | Household tables throughout, with soft delete. Old notifications are hidden after 90 days, never deleted. Account erasure is the one hard delete, through `eraseMember` only (R10). Audited, with personal rows visible only to their owner. Times in UTC; quiet hours and reminders in the house's zone (R8, R9). | Pass |
| IV. Every acceptance criterion tested | All 57 criteria map to tests named `008 AC-x.y` and to quickstart steps. Isolation tests between two people of one house and between houses. Real-phone checks are listed in pre-production checks, each with a laptop test of the same feature. | Pass |
| V. Simplicity and zero cost | One new package, `web-push` (standard, small, recorded as a decision). No new service: Apple's and Google's push services are free and part of the phones. A hand-written worker, no toolkit (R2). | Pass |
| VI. Mobile-first, Hebrew-first, one design system | `NotificationBell` in `@/ui` and the gallery. Every text in he/en, notification texts included (R6). Start/end layout. Today in one column on phones, two from 1024 px. | Pass |
| VII. Reviewable by a human | One task per pull request, or a batch when you call `/batch-tasks`; you test and merge each. | Pass |
| VIII. Public repository, production-ready | The `notifications` switch hides everything and sends nothing in production. VAPID keys: names only in `.env.example`, fake values in CI. Push endpoints limited to known push services (no requests to made-up addresses). The action route needs the session and the same site. The payload holds only the text. | Pass |

**Post-design re-check (after Phase 1):** Pass. Complexity Tracking is empty.

## Flagged for the owner

Points the spec doesn't settle, which this plan decides. Tell me if you want any of them otherwise.

1. **Account erasure isn't built yet** (R10). This spec makes and tests the piece that erases a person's notification data (`eraseMember`), and the erasure spec will call it. Until then, AC-6.2 is checked on that piece alone.
2. **"Done" from a reminder doesn't ask "Did this cost anything?"** (R7). The question needs the screen; you can still add the expense from the task.
3. **Declining from a phone notification has no reason** (R7). To give one, decline in the app.
4. **The install step counts as done after the first device** (R12). If you later turn every device off, it doesn't come back on the checklist; Profile → Notifications still shows "This device: off".
5. **Asked once per repeating task** (R9). For a repeating task, each person is asked once, the first time, even if they decline an occurrence. Later occurrences wait in "Waiting for my answer" without a new notification.
6. **Times for things without a time** (R9). The open-pool alert and "Bill waiting" go out from 09:00 on their day, like undated reminders, so nobody is woken at midnight even without quiet hours.
7. **"Coming up" on Today** starts tomorrow (R13): today's events are already in "Today".
8. **Technical, for your information:**
   - **One new package**, `web-push` (R3), and four new scheduled jobs, one of them every minute. All free.
   - **The architecture's sketch changes a little** (R1, R6, R8): a `deliveries` table, quiet periods by day and time, and the text written when shown instead of stored. docs/architecture/data-model.md and architecture.md are updated in this PR, with decisions #78–#83.

## Project Structure

### Documentation (this feature)

```text
specs/008-notifications-today/
├── spec.md
├── plan.md                    # this file
├── research.md                # R1–R16
├── data-model.md              # notifications schema, tasks reminders, audit rule
├── quickstart.md              # validation scenarios
├── contracts/
│   ├── routes.md
│   └── notifications-module.md
├── checklists/requirements.md
└── tasks.md                   # /speckit-tasks
```

### Source Code (repository root)

New or changed in this spec:

```text
public/sw.js                                  # the service worker (R2)

supabase/
├── migrations/0021_notifications.sql         # schema, tables, policies, audit rule, switch, setup step
├── migrations/0022_notifications_send_job.sql # cron.schedule for notifications-send (T004)
├── migrations/00NN_reminders.sql             # tasks reminder columns, house_defaults, filling in (next free number)
├── migrations/00NN_<job>_job.sql             # each later job's cron.schedule, its own file (next free number)
└── tests/notifications.test.sql              # pgTAP

scripts/vapid-keys.ts, seed-notifications.ts  # print a key pair; House A's notifications

src/
├── proxy.ts                                  # matcher leaves /sw.js alone
├── lib/
│   ├── security-headers.ts                   # worker-src 'self'
│   ├── release.ts                            # FEATURES += "notifications"
│   ├── env.ts                                # VAPID settings
│   ├── push/                                 # web-push wrapper, the fake for tests
│   └── jobs/registry.ts (+ notificationsSend, tasksReminders, tasksUnassignedSoon, financeBillsWaiting)
├── modules/notifications/
│   ├── index.ts                              # contract: contracts/notifications-module.md
│   ├── rules/quiet.ts, device-label.ts, catalog.ts, retry.ts
│   ├── commands/, queries/, send/
│   ├── messages.ts                           # writes a row's text in a language (R6)
│   └── errors.ts, schemas.ts
├── modules/tasks/                            # enqueue/withdraw calls, reminders, defaults, Today queries
├── modules/shopping/                         # going shopping, list counts, trip state
├── modules/finance/                          # bills starting to wait, period state, withdraw on Paid
├── modules/identity/                         # listAdults, getNotificationProfiles, "notifications" step
├── app/
│   ├── (app)/(shell)/page.tsx                # Today (R13)
│   ├── (app)/(shell)/notifications/          # the list
│   ├── (app)/(shell)/profile/notifications/  # personal settings
│   ├── (app)/(shell)/settings/house/notifications/
│   ├── (app)/(shell)/layout.tsx, ShellClient.tsx  # bell, ?n= read, worker registration
│   ├── (app)/setup/notifications/            # the install step
│   ├── api/notifications/[id]/action, read   # the buttons, the tap
│   ├── sign-out/                             # turns off this device
│   └── (shell)/members/actions.ts, profile/actions.ts, removal-callers.test.ts  # releaseMember
└── ui/components/NotificationBell.tsx

messages/he.json, en.json                     # notifications.*, Today, settings

tests/
├── integration/notifications-*.test.ts, isolation.test.ts (+ notifications)
└── e2e/notifications-*.spec.ts, today.spec.ts

docs/
├── product/notifications.md, tasks.md, events.md, ui-ux.md, privacy.md, houses-and-members.md  # this PR
├── architecture/data-model.md, architecture.md, decisions.md (#78–#83)                         # this PR
├── pre-production-checks.md                  # with the tasks that need real phones
└── runbooks/push-keys.md                     # making and adding the VAPID keys
```

**Structure Decision**: unchanged from spec 001. This spec adds the `notifications` module (its first code), one component in `src/ui`, a static service worker and four jobs.

## Build order (input for `/speckit-tasks`)

Each step is one or more task pull requests into `main` (or a batch, when you call `/batch-tasks`). Screens start at step 4, behind `notifications`.

1. **Database and rules** (data-model.md, R1, R8, R10, R11): migration 0021, pgTAP for every rule, regenerated types, `notifications` in `FEATURES`; `rules/quiet.ts`, `device-label.ts` and `catalog.ts` with unit tests.
2. **Sending** (R2–R4): `web-push`, the VAPID settings and `npm run vapid-keys`, the runbook; `enqueue`, `sendDue` with the fake push service, retries and bundling; the `notifications-send` job and its cron in migration 0022; `public/sw.js`, the security header and the proxy matcher. The privacy page says what privacy.md now says about push services (FR-019). *Needs you first:* the push keys in Vercel (Owner actions).
3. **Turning on, US1:** `registerDevice` and the rest, `/setup/notifications`, `/profile/notifications` (device part), the setup step, sign-out turning off the device. Pre-production checks for iPhone and Android.
4. **The list, US2:** `NotificationBell`, `/notifications`, `?n=`, mark read, `countUnread` in the layout.
5. **The catalog, US3:** enqueue and withdraw in tasks, shopping and finance; the action route and the worker's buttons; texts in he/en; `tasks-unassigned-soon` and `finance-bills-waiting` jobs.
6. **Reminders, US4:** the reminders migration (next free number), `remindAt` with tests, the form fields, house defaults, `tasks-reminders`.
7. **Types and quiet hours, US5:** personal settings, bundling in practice, withdraw during quiet hours.
8. **Removal and isolation, US6–US7:** `releaseMember` in the remove and leave actions, `eraseMember`, the full isolation and role sweep, the production-mode switch test, the seed.
9. **Today, US8:** the new queries and the page, in both widths.
10. **Release:** you run the quickstart and the pre-production checks, then turn on `notifications`.

Today (step 9) doesn't depend on steps 1–8; it can be built earlier if you'd like to see it sooner.

## Owner actions (things only you can do)

| When | What | Guide |
| --- | --- | --- |
| This PR | Approve the plan, including flagged points 1–7. | This PR |
| Before step 2's pull request is tested | Run `npm run vapid-keys` twice. Add one pair to Vercel's **Preview** environment and the other to **Production**: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (the app's address). Redeploy. | docs/runbooks/push-keys.md (in step 2) |
| Each task or batch | Run its "How to test" on the preview and merge. | The pull request |
| Step 10 | Quickstart on two browsers and the pre-production checks on an iPhone and an Android phone, then turn on `notifications` in production. | quickstart.md, release-switches runbook |

## Risks

| Risk | Mitigation |
| --- | --- |
| Push doesn't arrive on iPhone | iPhone needs the home-screen app (iOS 16.4+); the step says so and offers no Allow button where it can't work (AC-1.2). Real-phone check before release. The list still has everything. |
| Sent for a change that rolled back, or sent twice | Enqueue inside the change's transaction; send only after commit; claims with `skip locked`; per-device deliveries (R4). Tested with a failing push service and two senders at once. |
| A notification wakes someone for something already handled | Withdraw by the module that changed it (R5); tested during quiet hours. |
| Someone in the house reads another person's notifications | Own-member policies on every table and on the audit log (R10); isolation tests between two adults of House A. |
| Homi's server is made to post to an internal address | Push endpoints limited to the known push-service hosts (R10). |
| The every-minute job uses up a free tier | 1,440 short calls a day, within Vercel Hobby and Supabase Free; the job does nothing when nothing is due. |
| The worker breaks pages or gets stuck on an old version | No caching or `fetch` handler; served with `no-cache` (R2). |
| Reminders at the wrong time around summer time | `remindAt` and `quietUntil` are pure functions tested on the changeover days (R8, R9). |
| A key leaks | Only the private key is secret, in Vercel. If it leaks, a new pair is made and everyone turns notifications on again (runbook). |

## Complexity Tracking

No constitution violations. Nothing to justify.
