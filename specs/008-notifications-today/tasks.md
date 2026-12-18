---
description: "Tasks for spec 008 — Notifications and Today"
---

# Tasks: Notifications and Today

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/routes.md](contracts/routes.md), [contracts/notifications-module.md](contracts/notifications-module.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution IV).
- Every acceptance criterion of this spec appears in the name of at least one automated test, with the spec number first: `"008 AC-3.7 nobody is notified about their own action"` (decision #54).
- `npm run check:ac` requires a criterion's test once a ticked task lists it under **Covers**, and every criterion once all tasks are ticked.
- No manual-only exceptions are expected. What only a real phone shows is added to [docs/pre-production-checks.md](../../docs/pre-production-checks.md) by the task that builds it, with a laptop test of the same feature (CLAUDE.md, "Phone-only checks").
- Integration tests never call Apple or Google: a fake push service records what would have been sent (research R16).

**Organization**: one task = one pull request on branch `008-notifications-today/<task-id>` into `main`, or a batch of consecutive tasks when the product owner calls `/batch-tasks` (constitution 3.0.0).
- **Order:** the plan's build order. First the database, the module's rules and sending, with no screens, so nothing is visible in production without the switch. Then the user stories, and Today last.
- **Most stories** are split into a module task (functions and integration tests) and a screens task.
- **User Story 7** (only the person and their house) is built into every task and checked across everything in T017.

**Story order**: by the plan, not strictly by priority. Removal and erasure (US6, P1) come after quiet hours (US5, P2), because they release what US3–US5 create. Today (US8) is independent of the rest and can be built at any point after T001; see "Dependencies".

**"(… part)" in Covers**: the task builds and tests that part of the criterion; a later task finishes it. The test it adds already carries the criterion's id.

**Release switch**:
- **Gated by `notifications`** (FR-018), from T006 on: every new page calls `requireReleased("notifications")`, every action checks it, and the bell, the reminder fields, the house defaults and the install step check `isReleased("notifications")`.
- **`enqueue`** writes nothing in production while the switch is off (T003).
- **Today's new sections** follow the `tasks`, `shopping` and `finance` switches instead (AC-8.9).
- Locally and on previews every switch is on.

**Owner first**: the push keys go in Vercel's Preview and Production environments before T004's pull request is tested (plan, "Owner actions"; the runbook comes with T004): from T004 on, previews and production need them to build. T006 is the first task that uses them on a screen.

**How to read a task**: the checklist line says what and where. The indented block says what must be merged first (**Blocked by**), which acceptance criteria it covers, the files, its own acceptance criteria, its tests, and the steps you run before ticking the pull request's checklist.

---

## Phase 1: Setup

No setup task. The plan (PR #127) and this list are the setup. The one new package, `web-push`, arrives with the task that sends (T004).

---

## Phase 2: Foundational (database, rules, enqueue, sending, the service worker)

**Purpose**: the tables and their rules, the module's pure rules, `enqueue` and `withdraw`, sending through a fake push service, and the service worker. No screens; nothing visible in production.

**Independent test**: `npm run test:db && npm run test:integration && npm run test:unit` pass, including the new `008 AC-…` tests.

- [x] T001 Add the notifications schema, its rules, the audit-log rule, the `notifications` switch and setup step in supabase/migrations/0021_notifications.sql
  - **Blocked by**: none (the plan, PR #127, is merged)
  - **Covers**: AC-7.1 (database part), AC-7.3 (database part)
  - **Files**: supabase/migrations/0021_notifications.sql, supabase/tests/notifications.test.sql, src/lib/db/types.ts (regenerated with `npm run db:types`), src/lib/release.ts (`FEATURES` gains `notifications`) and its test, src/modules/identity/schemas.ts (`SetupStep` gains `notifications`), finishSetupStep.ts (a personal step, like "you") and getSetupChecklist.ts (not offered yet: T006 adds it to the checklist), messages/*.json (`checklist.notifications`, for T006), tests/integration/isolation.test.ts (every new table), tests/integration/fixtures.ts and tests/e2e/fixtures.ts (clean-up of notifications rows; one row in every new table for isolation), docs/architecture/data-model.md and data-model.md here (the audit log's rule looks the row up, `notifications.is_own_row`, because an update's entry holds only what changed)
  - **Acceptance criteria**:
    - Schema `notifications` with `push_subscriptions`, `queue`, `deliveries`, `preferences`, `quiet_hours`:
      - each through `platform.enable_household_table`, with `unique (house_id, id)` and `grant usage` as for tasks;
      - kept off Supabase's REST API (decision #34).
    - Field rules exactly as in [data-model.md](data-model.md):
      - `push_subscriptions.endpoint` (https, push-service host list, unique among undeleted), `push_subscriptions.p256dh`, `push_subscriptions.auth`, `push_subscriptions.label`, `push_subscriptions.last_used_at`, `push_subscriptions.failed_at`;
      - `queue.type`, `queue.actor_member_id` (never the recipient), `queue.subject_type`, `queue.subject_id`, `queue.params`, `queue.link` (starts with `/`), `queue.actions`, `queue.dedupe_key` (unique per member where set), `queue.deliver_after`, `queue.claimed_until`, `queue.sent_at`, `queue.withdrawn_at`, `queue.read_at`;
      - `deliveries.queue_id`, `deliveries.subscription_id` (unique together), `deliveries.sent_at`, `deliveries.attempts` (0–5), `deliveries.next_attempt_at`, `deliveries.last_error`;
      - `preferences.type` (not `test` or `summary`; unique per member among undeleted), `preferences.enabled`;
      - `quiet_hours.start_day`, `quiet_hours.end_day` (both null or both 0–6), `quiet_hours.start_time`, `quiet_hours.end_time`, and at most 10 undeleted per member (trigger).
    - The indexes of data-model.md.
    - Every `member_id` is a composite foreign key `(house_id, member_id)` → `identity.members` (decision #61). Every reference between these tables is a composite key too.
    - A restrictive own-member policy for select, insert and update on every table (research R10).
    - The restrictive policy on `platform.audit_log` from data-model.md.
    - `identity.setup_steps`: the step and personal-step checks of data-model.md.
    - `platform.release_switches` row `notifications`, off.
  - **Tests**:
    - pgTAP (supabase/tests/notifications.test.sql): each check and the push host list (a made-up host is refused), the dedupe key, the 10-period trigger, each composite key refusing a row pointing into the other house, and the `notifications` setup step needing a member.
    - pgTAP "008 AC-7.1 a member can't read or change another member's notifications rows in the same house", over every table.
    - pgTAP "008 AC-7.3 a notifications change is in the audit log, readable only by its member".
    - Integration "008 AC-7.1 a member of House A can't read or change House B's notifications rows" over every new table (read, insert, update, soft delete).
    - The convention test passes for every new table; release.test.ts finds the `notifications` row.
  - **How to test manually**: `npm run db:reset && npm run test:db`: passes. In local Supabase Studio, the `notifications` schema has the five tables and the switch `notifications` is off.

- [x] T002 [P] Start the notifications module: errors, schemas, the catalog, quiet hours, device labels, and identity's lookups
  - **Blocked by**: T001
  - **Covers**: AC-5.3 (rule part), AC-5.4 (rule part), AC-5.7
  - **Files**:
    - src/modules/notifications/{index.ts,errors.ts (+ test),schemas.ts (+ test),current.ts}
    - src/modules/notifications/rules/{catalog.ts,quiet.ts,device-label.ts,retry.ts} (+ a test each)
    - src/modules/identity/queries/{listAdults,getNotificationProfiles}.ts and identity's index.ts
    - src/lib/zoned-time.ts (+ test): the house-clock helpers, moved from src/modules/tasks/times.ts (which re-exports them), so quiet hours use them without importing tasks
    - tests/integration/identity.test.ts (the two lookups)
    - messages/he.json, messages/en.json (`NotificationError` messages)
    - docs/architecture/architecture.md (module structure: notifications' first code, change log)
    - .dependency-cruiser.cjs only if the new module needs listing
  - **Acceptance criteria**:
    - `NotificationError` with codes in finance's and tasks' style (`not-allowed`, `invalid`, `not-found`, `changed`), each with a translated message; database refusals become `not-allowed` without internals.
    - `schemas.ts`: Zod pieces for `data-model.md`:
      - `push_subscriptions.endpoint` with the host list, `push_subscriptions.p256dh`, `push_subscriptions.auth`;
      - `queue.type`, `queue.link`, `queue.actions`;
      - `preferences.type`;
      - `quiet_hours.start_day`, `quiet_hours.end_day`, `quiet_hours.start_time`, `quiet_hours.end_time`.
    - `catalog.ts`: `NOTIFICATION_TYPES`, which feature switch each needs (`typeFeature`), and which actions each offers (research R6).
    - `quiet.ts`: `quietUntil(periods, now, timeZone)` as research R8 says:
      - "every day" periods cross midnight;
      - day-and-time periods cross the week's end;
      - overlapping and back-to-back periods count as one stretch;
      - the whole week covered gives `"never"`.
    - `device-label.ts`: "iPhone", "iPad", "Android", "Chrome on Windows", "Safari on Mac", "Firefox on Linux"… and "Browser" when unknown.
    - `retry.ts`: the next attempt after 1, 5, 15, 60 minutes, then none (research R4).
    - identity `listAdults(tx, houseId)`: active adults and admins with a login. `getNotificationProfiles(tx, memberIds)`: each person's language and their house's time zone.
  - **Tests**:
    - Unit "008 AC-5.3 a quiet period can be every day across midnight or from a day and time to a day and time" and "008 AC-5.4 a moment inside a quiet period waits until the stretch ends";
    - "008 AC-5.7 quiet hours follow the house's clock across the summer-time changes" (the Israeli changeover days of 2026 and 2027);
    - the whole week, "never";
    - every catalog type's feature and actions;
    - device labels from real user-agent strings;
    - the retry plan.
    - Integration: the two identity lookups leave out kids, removed members and other houses.
  - **How to test manually**: `npm run test:unit -- notifications && npm run test:integration -- identity`: pass.

- [x] T003 Add enqueue, withdraw and the notification texts to the notifications module
  - **Blocked by**: T002
  - **Covers**: AC-2.1 (module part), AC-3.7 (module part), AC-3.10, AC-3.11 (module part), AC-5.2 (module part), AC-5.4 (module part), AC-5.6 (module part), AC-7.4 (sending part)
  - **Files**: supabase/migrations/0021_notifications.sql (the `add_notification`, `delivery_settings` and `withdraw_notifications` functions: the own-member rules stop a person from writing another person's rows; data-model.md), supabase/tests/notifications.test.sql, src/modules/notifications/commands/{enqueue,withdraw}.ts, src/modules/notifications/messages.ts (writes a row's text and title in a language, research R6; the caller passes the names, from `identity.getMemberLabels` in the app), src/modules/notifications/index.ts, messages/he.json, messages/en.json (`notifications.text.*` for every type, `test` and `summary`), tests/integration/notifications-enqueue.test.ts
  - **Acceptance criteria**:
    - As in [contracts/notifications-module.md](contracts/notifications-module.md) for `enqueue` and `withdraw`.
    - `enqueue` makes one `queue` row per recipient and leaves out:
      - the actor;
      - anyone not an active adult of the house (kids, removed, another house's);
      - a `dedupeKey` that member already has.
    - `deliver_after` is:
      - **now**;
      - **or** `quietUntil` (T002) for the recipient's periods;
      - **or** null when the recipient turned the type off;
      - and stays null after `"never"` too (list only).
    - In production with `notifications` off, `enqueue` writes nothing (the switch read through `readReleaseSwitch`, as jobs do).
    - `withdraw(tx, { subject, types })` sets `withdrawn_at` on unsent rows of those types only.
    - `messages.ts` writes each type's title and text from its `params` in the given language:
      - names from `identity.getMemberLabels`, so "former member" and "deleted member" read as such;
      - dates and times with the app's formatters in the house's time zone;
      - amounts in shekels from agorot.
  - **Tests**:
    - Integration "008 AC-2.1 every notification is kept for its recipient, whether or not it will be pushed".
    - "008 AC-3.7 the person who caused it gets nothing".
    - "008 AC-3.11 kids, removed members and other houses' members are never notified".
    - "008 AC-5.2 a type turned off is in the list with no phone notification".
    - "008 AC-5.4 inside a quiet period the notification waits until it ends".
    - "008 AC-5.6 withdrawn notifications are not pushed and stay in the list".
    - "008 AC-7.4 in production with the switch off nothing is enqueued".
    - Unit "008 AC-3.10 a notification is written in the recipient's language with the house's date and time format", for each type in he and en.
    - A second `enqueue` with the same dedupe key adds nothing.
  - **How to test manually**: `npm run test:integration -- notifications-enqueue && npm run test:unit -- messages`: pass.

- [x] T004 Send notifications: `web-push`, the sender, deliveries, retries, the summary and the `notifications-send` job
  - **Blocked by**: T003
  - **Covers**: AC-1.7 (sending part), AC-5.5 (module part), AC-7.2 (payload part)
  - **Files**:
    - package.json and package-lock.json (`web-push` 4.0.0 with `--save-exact`; `npm run vapid-keys`);
    - scripts/vapid-keys.ts and its test;
    - src/lib/env.ts (+ test: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, required when `HOMI_ENV` is production or `test` (previews), optional locally with a warning (next.config.ts), all three or none) and .env.example (names only), specs/001-foundation/contracts/environment.md;
    - scripts/check-vercel-env.ts and its test (the three names on Preview, the private key Sensitive), docs/runbooks/accounts-setup.md (4.3), docs/runbooks/leaked-secret.md;
    - playwright.config.ts (the production-mode copy gets a pair made fresh for each run);
    - .github/workflows/ci.yml (the build job's obviously fake values);
    - src/lib/push/{outcome.ts,send.ts,fake.ts,web-push.d.ts} (what an answer means, the `web-push` wrapper, the fake push service for tests, types for `web-push`, which ships none);
    - src/modules/notifications/send/{sendDue.ts,claim.ts,summary.ts};
    - src/modules/identity/queries/getMemberNames.ts (names for the text without a signed-in person, for the sender);
    - src/lib/jobs/registry.ts (jobs that run their own transactions, research R4);
    - src/lib/jobs/notificationsSend.ts;
    - src/lib/notifications/send-after.ts (`after()` helper for actions);
    - supabase/migrations/0022_notifications_send_job.sql (the `notifications-send` schedule; later jobs get their own migration);
    - tests/integration/notifications-send.test.ts, tests/integration/jobs.test.ts;
    - docs/runbooks/push-keys.md (make two pairs, add them to Vercel Preview and Production, redeploy; what to do if the private key leaks);
    - README.md (`npm run vapid-keys`);
    - docs/architecture/decisions.md only if the approach differs from #78 and #80.
  - **Acceptance criteria**:
    - `sendDue(db, { memberId?, push })` as research R4 says:
      - claims due rows (`deliver_after <= now()`, not sent, not withdrawn, claim expired) with `for update skip locked`, up to 100, for two minutes, and commits;
      - then sends to each of the member's devices and records a `deliveries` row per device;
      - success sets `sent_at` and `last_used_at`;
      - 404 or 410 soft-deletes the subscription with `failed_at`;
      - 429 or 5xx sets `next_attempt_at` from `retry.ts`; after the last attempt it records `last_error` and stops;
      - a row is `sent_at` when every device has a result (or the member has no device).
    - **More than 3 rows** due for one member in one run: one `summary` push ("<n> new notifications in Homi", linking to `/notifications`), all marked sent.
    - **The payload** (encrypted by `web-push`) holds only the title, the text, the link, the actions and the notification's id (AC-7.2).
    - The `notifications-send` job runs `sendDue` for everyone. In production it does nothing while the switch is off. Supabase Cron calls it every minute (0022).
    - `npm run vapid-keys` prints a new pair and writes no file.
    - `npm audit --audit-level=high` passes after adding `web-push`.
  - **Tests**:
    - Integration with the fake push service:
      - "008 AC-1.7 a device the push service says is gone is dropped and the others still get it";
      - "008 AC-5.5 more than 3 waiting notifications go out as one summary";
      - "008 AC-7.2 the push payload holds only the text, the link, the actions and the id".
    - A failing device is retried on schedule and never sends twice to a device that succeeded (FR-016).
    - Two `sendDue` runs at the same moment send each row once.
    - A rolled-back `enqueue` sends nothing.
    - jobs.test.ts: `notifications-send` is registered and runs its own transactions.
    - env.test.ts: production without the keys fails to start, naming the setting.
  - **How to test manually**:
    1. `npm run vapid-keys`: it prints a public and a private key, and `git status` shows no new file.
    2. `npm run test:integration -- notifications-send`: passes.
    3. Follow docs/runbooks/push-keys.md before testing the pull request (plan, "Owner actions"): the preview builds only once the Preview keys are in Vercel.

- [x] T005 [P] Add the service worker, its security header and proxy exception, and the privacy text about push services
  - **Blocked by**: none
  - **Covers**: none (FR-019; the worker is tested end to end from T006 on)
  - **Files**:
    - public/sw.js;
    - src/lib/security-headers.ts (`worker-src 'self'`) and security-headers.test.ts;
    - src/proxy.ts (the matcher leaves `/sw.js` alone) and its test;
    - next.config.ts (`Cache-Control: no-cache` and `Service-Worker-Allowed: /` for `/sw.js`);
    - src/app/(public)/privacy/page.tsx and messages/*.json (the push services, as privacy.md now says), docs/product/privacy.md (change log);
    - tests/e2e/public-pages.spec.ts (where the privacy page's tests already are);
    - src/modules/notifications/messages.ts, send/sendDue.ts (each button's title in the person's language, in the payload, since the worker doesn't know the language);
    - docs/architecture/architecture.md (change log).
  - **Acceptance criteria** (research R2):
    - `public/sw.js`:
      - `push` shows the notification from the payload (title, body, the icon, `data` with link, id and actions; action buttons where the browser has them);
      - `notificationclick` with no action focuses an open Homi window or opens one at `link?n=<id>`;
      - with an action, it posts `{ action }` to `/api/notifications/<id>/action` and shows the answer's `message` as a short notification. A 401, or any answer without a `message`, opens the link instead (the route arrives in T012; until then the worker opens the link). "Open the list" and "Enter amount" open the link: they need the screen;
      - no `fetch` handler, no caching.
    - The Content Security Policy has `worker-src 'self'`.
    - A signed-out request to `/sw.js` gets the file, not the sign-in page.
    - The privacy page lists the push services as privacy.md does (FR-019).
  - **Tests**:
    - Unit: the policy includes `worker-src 'self'`, and the proxy matcher skips `/sw.js`.
    - e2e: signed out, `/sw.js` answers 200 with JavaScript; the privacy page names the push services in he and en.
  - **How to test manually**: on the preview, signed out, open `/sw.js`: you see the script, not sign-in. Open `/privacy` in Hebrew and English: it mentions the push services and that notifications are encrypted for your device.

**Checkpoint**: notifications can be made, sent and withdrawn in tests; nothing visible yet.

---

## Phase 3: User Story 1 — Turning on notifications (P1) 🎯 MVP

**Goal**: a person allows notifications on a device, from the install step or their profile, and gets a test notification.

**Independent test**: quickstart Scenario 1.

- [x] T006 [US1] Turn on notifications: devices, the install step, this device in the profile, and sign-out
  - **Blocked by**: T004, T005; **needs the owner first**: the push keys in Vercel's Preview environment (docs/runbooks/push-keys.md)
  - **Covers**: AC-1.1, AC-1.2, AC-1.3, AC-1.4, AC-1.5, AC-1.6, AC-1.7, AC-6.3, AC-7.4 (screens part)
  - **Files**:
    - src/modules/notifications/commands/devices.ts (`registerDevice`, `removeDevice`, `sendTest`), src/modules/notifications/queries/getMySettings.ts (device part), index.ts;
    - supabase/migrations/0023_notifications_devices.sql (`notifications.take_over_device`, one browser used by two accounts) and supabase/tests/notifications-devices.test.sql;
    - src/app/(app)/(shell)/notifications/{notifications-server.ts (the switch, like shopping-server.ts), device-actions.ts (turning this device on and off, the test; shared by the step and the profile), DeviceStatus.tsx (what this browser can do, and the iPhone and blocked help)};
    - src/modules/identity/queries/getSetupChecklist.ts (the `notifications` step) and finishSetupStep;
    - src/app/(app)/setup/notifications/{page.tsx,AllowNotifications.tsx}, src/app/(app)/setup/next-step.ts (+ test: the last step), releases.ts, and the Shopping step (Save and Skip go on to it);
    - src/app/(app)/(shell)/profile/notifications/{page.tsx,ThisDevice.tsx}, a link from the profile page;
    - src/lib/notifications/{browser.ts (support, standalone, permission, subscribe), device-cookie.ts};
    - src/app/(app)/(shell)/ShellClient.tsx (registers the worker while released);
    - src/app/sign-out/route.ts (turns off this device);
    - messages/*.json;
    - src/lib/push/send.ts and src/lib/env.ts (`HOMI_FAKE_PUSH`: local runs only, pushes accepted without being sent), playwright.config.ts (a push key pair for the local app, and the fake);
    - tests/integration/notifications-devices.test.ts, tests/e2e/notifications-setup.spec.ts, tests/e2e/notifications-browser.ts (the browser's subscription and permission, stood in for), tests/e2e/production/notifications.spec.ts; the setup tests that went home after Shopping or "you" now pass the new step;
    - docs/pre-production-checks.md (new checks, below).
  - **Acceptance criteria**:
    - As in [contracts/routes.md](contracts/routes.md) for `/setup/notifications` and `/profile/notifications` (the device part).
    - **The step** is the last guided step:
      - iPhone instructions, and "add to home screen" instead of Allow when it's iOS and not the installed app (AC-1.2);
      - Android instructions with Allow;
      - Allow asks the browser, subscribes with `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, saves the device (`registerDevice`), sets `homi_device`, marks the step finished and sends the test (AC-1.3);
      - one browser used by two accounts: the device's endpoint is unique across everyone, but a person can't see another's row, so registering takes the device over from the other person through a security-definer function with its own checks (found in the T001–T005 review);
      - a refusal or an earlier block shows how to allow it again (AC-1.4);
      - Skip goes home.
    - **The test notification** goes to that one device (the person's other devices are marked finished for it), and right away, even during quiet hours: it checks the device, and the person asked for it.
    - The checklist shows "Install and notifications" until the step is finished (AC-1.5; research R12).
    - **Profile → Notifications:**
      - this device on or off;
      - "Send a test";
      - how many devices the person has (AC-1.6).
    - **Sign-out** soft-deletes the `homi_device` device before ending the session, and the page drops the browser's subscription (AC-6.3).
    - Gated by `notifications` (AC-7.4).
  - **Tests**:
    - Integration:
      - "008 AC-1.3 allowing saves this device and sends the test notification";
      - "008 AC-1.6 a person turns a device off and on and sees how many they have";
      - "008 AC-1.7 every device of the person gets each notification";
      - "008 AC-6.3 signing out turns off this device only";
      - registering the same endpoint again restores it;
      - another member's device can't be removed.
    - e2e on Chromium (phone profile, he and en), with notification permission granted and the fake push service:
      - "008 AC-1.1 the guided steps end with install and notifications, and it can be skipped";
      - "008 AC-1.3 allow, then the test notification is sent";
      - "008 AC-1.5 a member who skipped it sees it on the setup checklist until it's done";
      - "008 AC-1.6 profile shows this device and sends a test".
    - e2e with permission denied: "008 AC-1.4 blocked notifications say how to allow them".
    - e2e with an iPhone user agent, not standalone: "008 AC-1.2 iPhone in the browser shows how to add to the home screen, with no Allow button".
    - e2e production mode: "008 AC-7.4 with notifications off there's no step and no Notifications in the profile".
  - **How to test manually** (preview link, Chrome on your computer, House A's adult 2):
    1. Go to `/setup/notifications`. Tap "Allow notifications", allow it in Chrome: "Notifications are on" arrives.
    2. Profile → Notifications: "This device: on", 1 device. "Send a test": it arrives. Turn this device off and on.
    3. In a Chrome guest window, sign in as adult 1, block notifications for the site, open the step: it says they're blocked and how to allow them.
    4. As a member who skipped the step: Today's setup checklist shows "Install and notifications".
    5. Sign out and back in: Profile → Notifications says "This device: off".
    - Added to pre-production checks (switch `notifications`): installing on iPhone and allowing notifications from the home-screen app; allowing on Android in Chrome and in the installed app; the test notification on the lock screen.

---

## Phase 4: User Story 2 — The notification list (P1)

**Goal**: every notification is kept in a list behind a bell with an unread count.

**Independent test**: quickstart Scenario 2.

- [x] T007 [P] [US2] Add NotificationBell to src/ui/components/
  - **Blocked by**: none
  - **Covers**: AC-2.2 (component part)
  - **Files**: src/ui/components/NotificationBell.tsx (+ NotificationBell.test.tsx), src/ui/index.ts and icons.tsx (the bell icon), src/app/dev/ui/sections/NotificationsSection.tsx and page.tsx (gallery entry: none, 3, 12), messages/*.json, tests/e2e/gallery.spec.ts, docs/architecture/ui-components.md (components table, change log)
  - **Acceptance criteria**:
    - A link with a bell icon, at least 44 px.
    - The count is shown as 1–9 or "9+", hidden at 0.
    - The accessible name says how many are unread ("3 unread notifications").
    - Works in the top bar and in the sidebar; mirrored right-to-left; light and dark; axe passes.
  - **Tests**: unit "008 AC-2.2 the bell shows the unread count up to 9+ and nothing at zero", and its accessible name; the gallery's size and axe checks.
  - **How to test manually**: `/dev/ui?lang=he` and `?lang=en&theme=dark`: the bell shows nothing, 3 and "9+", and mirrors correctly.

- [x] T008 [US2] Build the notification list: `/notifications`, the bell in the frame, marking read
  - **Blocked by**: T006, T007
  - **Covers**: AC-2.1, AC-2.2, AC-2.3, AC-2.4, AC-2.5, AC-2.6, AC-2.7 (list part), AC-2.8
  - **Files**:
    - src/modules/notifications/queries/{listMine,countUnread}.ts, commands/markRead.ts, index.ts;
    - src/app/(app)/(shell)/notifications/{page.tsx,NotificationRow.tsx,row-words.ts,MarkAllRead.tsx,actions.ts};
    - src/ui/components/NotificationRow.tsx (the row's look, with its gallery section), TopBar.tsx (`NavMenuProvider`'s `end`: the bell under 1024 px), NavList.tsx (`bell`, for the sidebar), the `CheckCheck` icon;
    - src/app/(app)/(shell)/layout.tsx and ShellClient.tsx (the bell, `countUnread` while released, `?n=` marks read);
    - src/app/api/notifications/read/route.ts (the worker's tap) and public/sw.js (posts it);
    - src/modules/tasks/queries/getTaskState.ts (brought forward from T009) and src/app/(app)/(shell)/tasks/[id]/page.tsx: a deleted task's page says it was deleted (AC-2.7; spec, edge cases);
    - messages/*.json;
    - tests/integration/notifications-list.test.ts, tests/e2e/notifications-list.spec.ts (the phone projects), tests/e2e/shell/navigation.spec.ts (the bell's place, phones and computers), tests/e2e/production/notifications.spec.ts (AC-7.4: no bell, no list).
  - **Built**: a row opens its link with `?n=<id>`, like a phone notification, so the frame marks both the same way.
  - **Acceptance criteria**:
    - As in [contracts/routes.md](contracts/routes.md) for `/notifications`, `?n=`, the frame and `POST /api/notifications/read` (same site, own rows only).
    - `listMine`:
      - the last 90 days, newest first, 30 at a time, with text written in the caller's language (T003);
      - each row links to its `link` and shows when and whether it's read;
      - here a row has no buttons yet (T012).
    - A row's link to something since deleted opens it as it is now ("deleted"), and the row stays (AC-2.7, list part).
    - "Mark all as read".
  - **Tests**:
    - Integration:
      - "008 AC-2.3 the list is newest first with read and unread";
      - "008 AC-2.5 mark all as read clears the count";
      - "008 AC-2.8 notifications older than 90 days are not listed";
      - someone else's notification can't be marked read.
    - e2e (phone and desktop, he and en):
      - "008 AC-2.1 a notification sent while the phone was off is in the list";
      - "008 AC-2.2 the bell shows the unread count in the top bar on phones and the sidebar on computers";
      - "008 AC-2.4 tapping a row opens it and marks it read";
      - "008 AC-2.6 opening a link from a phone notification marks it read";
      - "008 AC-2.7 a notification about a deleted task still opens it as deleted".
  - **How to test manually** (preview, House A's adult 2):
    1. As adult 2, Profile → Notifications → "Send a test" three times (the catalog's notifications arrive with T009–T011).
    2. The bell shows 3. Open it: newest first, unread marked.
    3. Tap one: it opens and the number goes down. "Mark all as read": no number.
    4. At 1280 px wide the bell is in the sidebar. Repeat in English.

---

## Phase 5: User Story 3 — What notifies whom (P1)

**Goal**: the catalog's notifications, to the right people, with buttons on the notification.

**Independent test**: quickstart Scenario 3.

- [x] T009 [US3] Notify about tasks: asked, accepted or declined, new comment, with withdraw
  - **Blocked by**: T003
  - **Covers**: AC-3.1, AC-3.2, AC-3.4, AC-3.7, AC-5.6 (tasks part)
  - **Files**:
    - src/modules/tasks/notify.ts (what tasks tells notifications, in one place);
    - src/modules/tasks/commands/{createTask.ts,updateTask.ts,series-changes.ts,answerTask.ts,takeTask.ts,markDone.ts,cancelTask.ts,deleteTask.ts,comments.ts,createUpcomingOccurrences.ts} (assigning is in create, update and "from now on"; `assignment.ts` itself is unchanged);
    - src/modules/tasks/index.ts (`getTaskState` came with T008);
    - src/app/(app)/(shell)/tasks/actions.ts and tasks-server.ts (send after commit: `sendHouseAfterResponse` in `src/lib/notifications/send-after.ts`, with `sendDue`'s new `houseId`);
    - tests/integration/notifications-tasks.test.ts.
  - **Built**: a repeating task's ask is about the person's earliest waiting turn; accepting any turn withdraws it. A "from now on" change that moves who does it splits the series, so its people are asked again about the new one.
  - **Acceptance criteria** (research R5, R9):
    - **Assigning** another adult (create, edit, reassign) enqueues `task_asked` to the assignee, with Accept and Decline and link `/tasks/<id>`. A repeating series uses key `series:<id>:asked`, so each person is asked once per series; rotation too.
    - **Accepting or declining** enqueues `task_answered` to `assigned_by` (unless it's the same person), with the reason when given.
    - **A comment** enqueues `task_comment` to the assignee and the creator, once each, never the author, with the start of the comment.
    - **Withdraw:** take, answer, reassign, cancel, done and delete withdraw the task's `task_asked` and `task_unassigned_soon`; done, cancel and delete also withdraw `task_reminder`.
    - `getTaskState(tx, id)`: status, assignee, deleted (built in T008).
    - Notifications are sent right after the action commits (`after()`).
  - **Tests**: integration (fake push service):
    - "008 AC-3.1 assigning someone notifies them with accept and decline";
    - "008 AC-3.1 a repeating task asks each person once";
    - "008 AC-3.2 whoever assigned it hears the answer and the reason";
    - "008 AC-3.4 a comment notifies the assignee and the creator once each";
    - "008 AC-3.7 assigning yourself and your own comment notify nobody";
    - "008 AC-5.6 a task taken during quiet hours is not pushed when they end".
  - **How to test manually** (preview, two browsers with notifications on):
    1. As adult 1, assign "Take Noam to the dentist" to adult 2: adult 2's browser shows "<adult 1> asked you to take: …".
    2. Adult 2 accepts in the app: adult 1 gets "<adult 2> accepted".
    3. Assign another; adult 2 declines with a reason: adult 1 gets it with the reason.
    4. Adult 1 comments on a task adult 2 created: adult 2 gets it; adult 1 gets nothing.
    5. Adult 1 assigns a task to themself: nobody gets anything.

- [x] T010 [US3] Notify about going shopping and bills waiting, with their withdraw and the bills job
  - **Blocked by**: T003
  - **Covers**: AC-3.5, AC-3.6, AC-5.6 (shopping and finance part)
  - **Files**:
    - src/modules/shopping/commands/{setGoing,finishTrip}.ts, src/modules/shopping/queries/getTripState.ts, index.ts;
    - src/modules/finance/commands/confirmBillPeriod.ts, src/modules/finance/queries/{listBillPeriodsStartingToWait,getBillPeriodState}.ts, index.ts;
    - src/lib/jobs/financeBillsWaiting.ts and registry.ts;
    - supabase/migrations/0024_finance_bills_waiting_job.sql (the `finance-bills-waiting` schedule);
    - the shopping page's `setGoingAction` (send after commit; confirming a bill and finishing a trip only take back, so they send nothing);
    - tests/integration/notifications-shopping.test.ts, tests/integration/notifications-bills.test.ts, tests/integration/jobs.test.ts (the schedule).
  - **Built**: "Bill waiting" opens the payment's page (`/money/bills/<id>/<month>`), where "Paid" or "Enter amount" is.
  - **Acceptance criteria**:
    - **"I'm going shopping"** enqueues `going_shopping` to every other adult, with "Open list" and the list's name.
    - **"Not going after all" and finishing the trip** withdraw it.
    - **The `finance-bills-waiting` job** (hourly at minute 25):
      - from 09:00 house time on a payment date, enqueues `bill_waiting` to every adult, keyed `bill:<id>:<month>`;
      - Paid for a fixed bill, Enter amount for a variable one;
      - a period already waiting when the feature arrived sends nothing;
      - does nothing in production while `finance` or `notifications` is off.
    - **Confirming a bill period** withdraws its `bill_waiting`.
    - `getTripState`, `getBillPeriodState` for the list's buttons.
  - **Tests**: integration:
    - "008 AC-3.5 going shopping notifies the other adults with open list";
    - "008 AC-3.6 a bill whose payment date came notifies every adult once, from 09:00";
    - "008 AC-5.6 not going after all and a paid bill are not pushed after quiet hours";
    - the job twice adds nothing.
  - **How to test manually** (preview, two browsers):
    1. As adult 1, tap "I'm going shopping": adult 2 gets "<adult 1> is going shopping (Supermarket)".
    2. Locally, with a fixed bill due today: `npm run job -- finance-bills-waiting` after 09:00: both adults get "Bill waiting". Run it again: nothing new.

- [x] T011 [US3] Alert all adults about unassigned tasks due within 2 days
  - **Blocked by**: T009
  - **Covers**: AC-3.3
  - **Files**: src/modules/tasks/commands/alertUnassignedSoon.ts, index.ts, src/lib/jobs/tasksUnassignedSoon.ts and registry.ts, supabase/migrations/0025_tasks_unassigned_soon_job.sql (the `tasks-unassigned-soon` schedule), tests/integration/notifications-tasks.test.ts, tests/integration/jobs.test.ts (the schedule)
  - **Acceptance criteria** (research R9):
    - **Which tasks:** Open, not deleted, due within the next 2 days:
      - an appointment starting within 48 hours;
      - a to-do due today, tomorrow or the day after, from 09:00 house time.
    - **What:** every adult gets `task_unassigned_soon` with "I'll take it", keyed `task:<id>:unassigned-soon`.
    - **The job:** hourly at minute 20; does nothing in production while `tasks` or `notifications` is off.
  - **Tests**: integration "008 AC-3.3 an open task due within 2 days notifies every adult once with I'll take it"; a task taken before then sends nothing; the job twice adds nothing.
  - **How to test manually**: locally, add an open to-do due tomorrow, then `npm run job -- tasks-unassigned-soon` (after 09:00): both adults get "Nobody has taken". Run it again: nothing new.

- [x] T012 [US3] Act from a notification: the action route, the worker's buttons, and buttons in the list
  - **Blocked by**: T008, T009, T010, T011
  - **Covers**: AC-2.7, AC-3.8, AC-3.9
  - **Files**:
    - src/app/api/notifications/[id]/action/route.ts (+ test), and a test for T008's read route;
    - src/modules/notifications/queries/getForAction.ts;
    - public/sw.js (the follow-up notification and 401 opening the link were already in T005; a tap now adds `from=notification`);
    - src/app/(app)/(shell)/notifications/act-core.ts and act.ts (what a button does and whether it still applies, shared by the route and the list), NotificationButtons.tsx, NotificationRow.tsx (buttons that still apply), actions.ts and page.tsx (each row's subject state from tasks, shopping and finance, research R5);
    - src/app/(app)/(shell)/tasks/[id]/page.tsx (`?from=notification` keeps the buttons at the top);
    - messages/*.json;
    - tests/integration/notifications-actions.test.ts, tests/e2e/notifications-actions.spec.ts;
    - docs/pre-production-checks.md.
  - **Acceptance criteria**:
    - As in [contracts/routes.md](contracts/routes.md) for `POST /api/notifications/[id]/action`:
      - same site, signed in, the caller's own notification, an action its type offers;
      - then the same server function the app's button calls (research R7);
      - a refusal (`changed`, already paid) answers 409 with what happened, and nothing changes;
      - Decline has no reason; Done doesn't ask "Did this cost anything?" (plan, flagged points 2–3).
    - In the list, a row's buttons show only while they still apply (AC-2.7).
    - Opened from a notification, a task page shows its buttons at the top (AC-3.9).
  - **Tests**:
    - Integration:
      - "008 AC-3.8 accept, decline, I'll take it, done and paid from a notification do what the app's buttons do";
      - "008 AC-3.8 an action that no longer applies changes nothing and says why";
      - another person's notification answers 404;
      - a cross-site request is refused;
      - signed out answers 401.
    - e2e:
      - "008 AC-2.7 a notification about a task someone else took has no buttons in the list";
      - "008 AC-3.9 opening a notification shows the same buttons on the task".
  - **How to test manually** (preview; Chrome on a computer shows notification buttons):
    1. As adult 1, assign a task to adult 2. On adult 2's notification, tap Accept without opening Homi: "Accepted" follows, and adult 1 gets "accepted".
    2. Assign another; before adult 2 answers, adult 1 reassigns it to themself. Adult 2 taps Accept on the old notification: "This task was given to someone else", and nothing changed.
    3. In adult 2's list, that row has no buttons.
    - Added to pre-production checks (switch `notifications`): the buttons on Android; on iPhone, tapping opens the task with its buttons.

---

## Phase 6: User Story 4 — Reminders (P1)

**Goal**: tasks and events remind their people, starting from the house's defaults.

**Independent test**: quickstart Scenario 4.

- [x] T013 [US4] Add the reminder field, the house defaults, and filling in existing tasks and events, in a new migration (`0026_reminders.sql`)
  - **Blocked by**: T003
  - **Covers**: AC-4.1, AC-4.3 (field part), AC-4.4, AC-4.5, AC-4.6 (filling-in part), AC-4.8
  - **Files**:
    - supabase/migrations/0026_reminders.sql, supabase/tests/tasks.test.sql (new checks), src/lib/db/types.ts;
    - src/modules/tasks/rules/remind-at.ts (+ test), src/modules/tasks/schemas.ts;
    - src/modules/tasks/reminders.ts (built: the house's defaults, and `remind_at` worked out again after each save from what the row holds, so every write path shares one rule), series.ts (occurrences copy the series' reminder);
    - src/modules/tasks/commands/{createTask,updateTask,createEvent,updateEvent,series-changes}.ts (createUpcomingOccurrences goes through series.ts), queries/{getTask,getEvent}.ts (their reminder, for the edit forms);
    - src/modules/tasks/commands/houseDefaults.ts and queries/getHouseDefaults.ts, index.ts;
    - src/app/(app)/(shell)/tasks/TaskForm.tsx and ReminderField.tsx (shared with the event form), the new and edit pages, actions.ts; events/EventForm.tsx, its pages and actions.ts;
    - src/app/(app)/(shell)/settings/house/notifications/{page.tsx,actions.ts,DefaultsForm.tsx} and a link from house settings;
    - messages/*.json;
    - tests/integration/tasks-reminders.test.ts, tests/e2e/reminders.spec.ts;
    - scripts/seed-tasks.ts (reminders on the seeded tasks and events).
  - **Acceptance criteria**:
    - The columns of [data-model.md](data-model.md):
      - `tasks.reminder`, `tasks.remind_at`, `tasks.reminded_for`;
      - `events.reminder`, `events.remind_at`, `events.reminded_for` (`hour_before` for time-slot events only);
      - `series.reminder`;
      - `house_defaults.task_reminder`, `house_defaults.event_reminder` (a household table, one row per house);
      - the partial indexes.
    - **Filling in** (AC-4.6): every task with a date and every event gets `day_before` and its `remind_at`; `reminded_for = remind_at` where the time has passed.
    - `remindAt(...)` (pure): from the date or time, the reminder and the house's zone. 09:00 for undated things (AC-4.4); null for `none` and for undated to-dos.
    - **On save:** a reminder whose time already passed is marked handled. Occurrences copy the series' reminder (AC-4.8).
    - **The forms:**
      - show "Reminder" with the choices of AC-4.1 and AC-4.3 when `notifications` is released and the task has a date;
      - start from the house default;
      - without the switch, rows still get the default.
    - **House settings → Notification defaults** (AC-4.5): a change applies only to new tasks and events.
  - **Tests**:
    - Unit:
      - "008 AC-4.1 a task's reminder choices and its time";
      - "008 AC-4.4 undated reminders are at 09:00 house time";
      - summer-time days.
    - pgTAP: the reminder checks.
    - Integration:
      - "008 AC-4.6 existing tasks and events get a day-before reminder and past ones are never sent";
      - "008 AC-4.8 each occurrence has the series' reminder";
      - "008 AC-4.5 the house default applies to new tasks and events only".
    - e2e (he and en): "008 AC-4.1 the task form starts from the house default"; "008 AC-4.3 the event form offers the event choices"; "008 AC-4.5 an adult changes the house defaults".
  - **How to test manually** (preview):
    1. Add a to-do due tomorrow: "Reminder" starts at "1 day before".
    2. Add a time-slot event: it offers "1 hour before"; an all-day one doesn't.
    3. House settings → Notification defaults: tasks "2 days before". A new task starts there; an existing one keeps its own.

- [x] T014 [US4] Send due reminders: the `tasks-reminders` job
  - **Blocked by**: T013
  - **Covers**: AC-4.2, AC-4.3, AC-4.6, AC-4.7
  - **Files**: src/modules/tasks/commands/sendDueReminders.ts, index.ts, src/lib/jobs/tasksReminders.ts and registry.ts, supabase/migrations/0027_tasks_reminders_job.sql (the `tasks-reminders` schedule), tests/integration/tasks-reminders.test.ts and jobs.test.ts, tests/e2e/reminders.spec.ts (and helpers in notifications-browser.ts), docs/pre-production-checks.md. No new messages: the reminder texts came with T003.
  - **Acceptance criteria** (research R9):
    - **Every 5 minutes**, for tasks and events where `remind_at <= now()`, `remind_at` isn't `reminded_for`, not deleted, and the task isn't Done or Cancelled:
      - enqueue `task_reminder` to the assignee (none if Open; "Done" for a to-do);
      - or `event_reminder` to the adult participants;
      - keyed `reminder:<kind>:<id>:<remind_at>`;
      - then set `reminded_for`.
    - **Late:** a reminder more than a day late is marked handled without sending.
    - **Moving** the date or time to later sends it again for the new time (AC-4.7).
    - **Switch:** does nothing in production while `tasks` or `notifications` is off.
  - **Tests**: integration:
    - "008 AC-4.2 a task's reminder goes to its assignee, and none while it's open";
    - "008 AC-4.3 an event's reminder goes to its adult participants";
    - "008 AC-4.6 a reminder whose time passed before the release is never sent";
    - "008 AC-4.7 a reminder follows a new date and is sent once per date";
    - the job twice sends once.
    - e2e: "008 AC-4.2 a reminder at the time arrives and opens the task".
  - **How to test manually** (preview, a browser with notifications on):
    1. Add an appointment starting in 3 minutes, assigned to yourself, "At the time": it arrives within 5 minutes.
    2. Move another appointment's date later: its reminder comes for the new date.
    - Added to pre-production checks (switch `notifications`): a reminder arriving on a locked phone and opening the task.

---

## Phase 7: User Story 5 — Choosing what to get, and quiet hours (P2)

**Goal**: each person turns types off and sets quiet periods.

**Independent test**: quickstart Scenario 5.

- [x] T015 [US5] Build types on or off and quiet periods in personal settings
  - **Blocked by**: T006, T009
  - **Covers**: AC-5.1, AC-5.2, AC-5.3, AC-5.4, AC-5.5, AC-5.6, AC-5.7 (screens part)
  - **Files**: src/modules/notifications/commands/settings.ts (built: `setTypeEnabled`, `addQuietPeriod` and `removeQuietPeriod` in one file), queries/getMySettings.ts (types and periods), index.ts, src/app/(app)/(shell)/profile/notifications/{TypesForm.tsx,QuietPeriods.tsx,actions.ts,page.tsx}, messages/*.json, tests/integration/notifications-settings.test.ts, tests/e2e/notifications-settings.spec.ts (and helpers in notifications-browser.ts)
  - **Built**: each type's on/off is a `Checkbox` (the UI library has no switch; ticked is on). Sending during and after quiet hours, bundling and withdrawing were already built in T003–T005; the e2e tests end the quiet hours by moving the waiting rows' time, since waiting for the real end would take hours.
  - **Acceptance criteria**:
    - Each type of a released feature with a switch, all on to start with (AC-5.1).
    - **Quiet periods** (at most 10): add as "every day" from a time to a time, or from a day and time to a day and time; remove (AC-5.3). Shown in the house's time zone (AC-5.7).
    - A change applies to notifications made after it (research R8).
  - **Tests**:
    - Integration: "008 AC-5.1 each type can be turned off and on, starting on"; an 11th period is refused; another member's settings can't be changed.
    - e2e (he and en):
      - "008 AC-5.2 a type turned off arrives in the list but not on the device";
      - "008 AC-5.3 a quiet period is added and removed";
      - "008 AC-5.4 a notification during quiet hours arrives when they end";
      - "008 AC-5.5 four waiting arrive as one";
      - "008 AC-5.6 a task taken back during quiet hours isn't pushed";
      - "008 AC-5.7 quiet periods are shown in the house's time".
  - **How to test manually** (preview, two browsers):
    1. As adult 2, turn off "Going shopping". Adult 1 goes shopping: no notification on adult 2's device, but it's in the list.
    2. Add a quiet period covering the next 10 minutes. Adult 1 assigns a task: it's in the list now and arrives when the period ends.
    3. During another quiet period, adult 1 causes four notifications: one "4 new notifications in Homi" arrives at the end.

---

## Phase 8: User Stories 6 and 7 — Removal, erasure, and only the person and their house (P1)

**Goal**: removed and erased people stop getting notifications; access is checked across everything.

**Independent test**: quickstart Scenario 6.

- [x] T016 [US6] Release a removed member's notifications and erase a person's notification data
  - **Blocked by**: T006, T009
  - **Covers**: AC-6.1, AC-6.2
  - **Built**: both in src/modules/notifications/commands/members.ts, calling database functions of migration 0028 (`notifications.release_member`, `notifications.erase_member`): the own-member rules stop an admin changing another person's rows directly. Erasing passes the hard-delete block through `platform.erasing` (decision #85; pgTAP in platform_triggers.test.sql).
  - **Files**: src/modules/notifications/commands/{releaseMember,eraseMember}.ts, index.ts, src/app/(app)/(shell)/members/actions.ts and profile/actions.ts (call `releaseMember` next to `releaseMemberTasks`), src/app/removal-callers.test.ts (checks `releaseMember(` too), tests/integration/notifications-removal.test.ts, docs/runbooks/account-erasure.md (the step for the notifications tables, for the erasure spec)
  - **Acceptance criteria** (research R10):
    - **`releaseMember(tx, memberId)`:** withdraws their unsent notifications and soft-deletes their devices, in the same transaction as the removal or leaving. A removed member no longer sees the house's list (row-level security).
    - **`eraseMember(tx, memberId)`** (service role):
      - removes for good their `push_subscriptions`, `queue` rows as recipient, `deliveries`, `preferences` and `quiet_hours`;
      - clears the start of their comments in others' `task_comment` rows;
      - in others' rows they read as "deleted member".
  - **Tests**: integration:
    - "008 AC-6.1 a removed or leaving member gets nothing more and their waiting notifications are dropped";
    - "008 AC-6.2 erasing a person removes their notification data for good and others' rows name a deleted member".
    - The removal-callers test fails if a caller forgets `releaseMember`.
  - **How to test manually** (preview): with a throwaway adult in House A who allowed notifications in their browser, remove them as admin, then tap "I'm going shopping" as another adult: the removed adult's browser gets nothing.

- [x] T017 [US7] Check access, audit and the switch across all of notifications, and seed House A's notifications
  - **Blocked by**: T012, T014, T015, T016
  - **Built**: the production e2e is tests/e2e/production/notifications.spec.ts (extended, not a new file); the AC-7.2 unit test is src/app/notification-links.test.ts. Seeded notifications are marked sent, so a preview never pushes them; reminders over the coming week come from the seeded tasks and events (T013).
  - **Covers**: AC-3.11, AC-7.1, AC-7.2, AC-7.3, AC-7.4
  - **Files**: tests/integration/notifications-access.test.ts, tests/e2e/notifications-production.spec.ts, scripts/seed-notifications.ts and scripts/seed.ts, tests/integration/seed.test.ts
  - **Acceptance criteria**:
    - **Access:** every command and query of [contracts/notifications-module.md](contracts/notifications-module.md):
      - works for the person themself;
      - is refused for another member of the same house, House B's members, removed members and signed-out callers;
      - nothing of another person is returned (SC-007).
    - **Audit:** every change is in the audit log and readable only by its person.
    - **Production mode with `notifications` off:**
      - no bell, no `/notifications` (not found);
      - no Notifications in the profile, no notification defaults, no reminder fields, no install step;
      - no rows enqueued.
    - **Seed** (made up):
      - House A's two adults get notifications of each type, read and unread;
      - a quiet period for adult 2;
      - tasks and events with reminders over the coming week;
      - House B gets nothing.
  - **Tests**:
    - Integration:
      - "008 AC-7.1 every notifications action is refused for anyone but the person";
      - "008 AC-7.3 every notifications change is audited and only its person reads it";
      - "008 AC-3.11 adults are notified only about their own house".
    - Unit: "008 AC-7.2 a notification links only inside Homi and its page needs the house".
    - Production e2e: "008 AC-7.4 with notifications off nothing of it is shown or sent".
    - seed.test.ts: each type is seeded.
  - **How to test manually** (preview):
    1. As House B's adult: the list and the bell show nothing of House A.
    2. As House A's adult 1, open adult 2's notification address (copy a link from adult 2's list): not found.

---

## Phase 9: User Story 8 — Today (P2)

**Goal**: Today shows what needs me, today's things and what's coming up.

**Independent test**: quickstart Scenario 7.

- [x] T018 [P] [US8] Add Today's queries to tasks and shopping
  - **Blocked by**: none
  - **Built**: each query takes an optional `now` (for the midnight tests). Today's done, cancelled and deleted tasks are left out, appointments included; events without a time come by their first day, so one that began yesterday is before today's all-day one. `listOpenDueSoon` uses T011's constants (`UNASSIGNED_SOON_HOURS`, `TODO_TIME`). `listCurrentListCounts` is `listLists` without the empty lists.
  - **Covers**: AC-8.2 (module part), AC-8.3 (module part), AC-8.4 (module part), AC-8.5 (module part)
  - **Files**: src/modules/tasks/queries/{listToday,listOpenDueSoon,listEventsComingUp}.ts, src/modules/tasks/index.ts, src/modules/shopping/queries/listCurrentListCounts.ts, src/modules/shopping/index.ts, tests/integration/today.test.ts
  - **Acceptance criteria** (research R13):
    - **`listToday(tx)`:**
      - today's appointments and time-slot events by time;
      - all-day and multi-day events covering today;
      - to-dos due today, not Done or Cancelled;
      - the caller's own overdue to-dos, marked;
      - all in the house's time zone.
    - **`listOpenDueSoon(tx)`:** Open tasks due within 2 days (as T011's rule).
    - **`listEventsComingUp(tx, 3)`:** events starting from tomorrow to 3 days ahead.
    - **`listCurrentListCounts(tx)`:** each current shopping list with its item count.
  - **Tests**: integration:
    - "008 AC-8.2 today lists appointments by time, all-day and multi-day events, to-dos due today and my overdue ones";
    - "008 AC-8.3 coming up lists events in the next 3 days";
    - "008 AC-8.4 the open pool due within 2 days";
    - "008 AC-8.5 each current shopping list with its item count";
    - around midnight in the house's zone.
  - **How to test manually**: `npm run test:integration -- today`: passes.

- [x] T019 [US8] Build Today's sections
  - **Blocked by**: T018
  - **Built**: the e2e tests are tests/e2e/shell/today.spec.ts (so they run on the desktop projects too) and tests/e2e/production/today.spec.ts; the sections share a `TodaySection.tsx` wrapper. From 1024 px waiting, today and the open pool are in the wide column, and coming up, shopping, bills and the setup checklist beside them. "Nothing needs you today" counts every section, the going-shopping sign and bills included, but not the setup checklist.
  - **Covers**: AC-8.1, AC-8.2, AC-8.3, AC-8.4, AC-8.5, AC-8.6, AC-8.7, AC-8.8, AC-8.9
  - **Files**: src/app/(app)/(shell)/page.tsx and new section components beside it (TodayWaiting, TodayItems, TodayOpenPool, TodayComingUp, TodayShopping), messages/*.json, tests/e2e/today.spec.ts (phone and desktop, he and en), tests/e2e/today-production.spec.ts
  - **Acceptance criteria**:
    - As in [contracts/routes.md](contracts/routes.md) for `/`:
      - sections in the order of AC-8.8, each hidden when empty;
      - "Nothing needs you today" when all are;
      - Accept and Decline and "I'll take it" as in Tasks;
      - one column on phones, two from 1024 px.
    - The existing parts (bills, going shopping, setup checklist) stay as built (AC-8.6).
    - **Switches:** each section shows only with its feature's switch on: tasks for 1–4, shopping for 5, finance for 6 (AC-8.9).
  - **Tests**:
    - e2e:
      - "008 AC-8.1 waiting for my answer comes first with accept and decline";
      - "008 AC-8.2 today's items in time order";
      - "008 AC-8.3 events coming up";
      - "008 AC-8.4 open-pool tasks due soon with I'll take it";
      - "008 AC-8.5 shopping lists with their counts";
      - "008 AC-8.6 bills and the setup checklist stay";
      - "008 AC-8.7 an empty house says nothing needs you today";
      - "008 AC-8.8 one column on phones and two from 1024 px".
    - Production e2e: "008 AC-8.9 with tasks off Today shows none of its sections".
  - **How to test manually** (preview, House A's seeded data):
    1. As adult 2, open Today: waiting, today's items, open pool due soon, coming up, shopping lists with counts, bills, in that order.
    2. Accept the waiting task from Today: it leaves the section.
    3. Widen to 1280 px: two columns.
    4. As a member of an empty house: "Nothing needs you today". Repeat in English.

**Checkpoint**: every user story is built and tested.

---

## Phase 10: Release

- [ ] T020 Release notifications: run the quickstart and the pre-production checks, and write specs/008-notifications-today/release-notes.md
  - **Blocked by**: T017, T019
  - **Covers**: none (checks SC-001–SC-009 on the real thing)
  - **Files**: specs/008-notifications-today/release-notes.md, specs/008-notifications-today/tasks.md
  - **Acceptance criteria**:
    - **Claude's checks:**
      - `npm run check:ac` reports every criterion covered; CI green on `main`;
      - production with `notifications` off shows none of it;
      - the four jobs run in production and send nothing while it's off.
    - **The owner's checks:**
      - the production push keys are in Vercel;
      - quickstart Scenarios 1–8 in two browsers, in Hebrew and English;
      - the pre-production checks on an iPhone and an Android phone, once the switch is on.
    - The owner turns on `notifications` when ready (docs/runbooks/release-switches.md) and runs a week (SC-009).
  - **Tests**: none new; `check:ac` must pass with every criterion required.
  - **How to test manually**: the release notes' owner section, as in specs 003, 005 and 007.

---

## Dependencies and execution order

| Task | Blocked by |
| --- | --- |
| T001 schema, rules, switch, step | — |
| T002 module start, quiet hours, labels | T001 |
| T003 enqueue, withdraw, texts | T002 |
| T004 sending, `web-push`, the send job | T003 |
| T005 service worker, header, privacy | — |
| T006 turning on (US1) | T004, T005; push keys in Vercel Preview |
| T007 NotificationBell | — |
| T008 the list (US2) | T006, T007 |
| T009 tasks notifications (US3) | T003 |
| T010 shopping and bills (US3) | T003 |
| T011 open-pool alert (US3) | T009 |
| T012 actions and buttons (US3) | T008, T009, T010, T011 |
| T013 reminder field and defaults (US4) | T003 |
| T014 the reminders job (US4) | T013 |
| T015 types and quiet periods (US5) | T006, T009 |
| T016 removal and erasure (US6) | T006, T009 |
| T017 access sweep and seed (US7) | T012, T014, T015, T016 |
| T018 Today's queries (US8) | — |
| T019 Today (US8) | T018 |
| T020 release | T017, T019 |

- Phase 2 must be merged before any notifications screen.
- Migrations: T001 is 0021 and T004 is 0022 (the send job). T013, T010, T011 and T014 each add their own migration with the next free number when they merge (migrations are numbered in the order they merge; one already applied is never run again, so a job's line can't be added to an earlier file).
- The repository routine is one task at a time, or a batch when the owner calls `/batch-tasks`. A batch stops before T006 until the push keys are in Vercel.

## Parallel opportunities

- **T005** (worker), **T007** (bell) and **T018** (Today's queries) touch none of the module's files and can be built any time.
- **After T003:** T009, T010 and T013 touch different modules.
- **Today (T018–T019)** doesn't need any notifications task; it can come first if you'd like to see it sooner.

## Implementation strategy

- **MVP (US1 + US2):** T001–T008. Devices, sending, the list and the bell work with the test notification only.
- **Then the catalog (US3) and reminders (US4):** the point of the feature.
- **Then quiet hours (US5),** the access sweep (US6–US7) and Today (US8), then the release.
- Nothing is visible in production until you turn on `notifications`, so every merge is safe.
