# Research: Notifications and Today

Decisions behind [plan.md](plan.md), checked against the code on `main` on 2026-12-16 (after spec 007 and PR #126). Earlier specs' decisions still hold; this file adds what notifications and Today need.

Three things are new here. Homi talks to a service outside itself, the phone maker's push service, which can be slow or fail (R3–R5). Something has to run in the person's browser when Homi isn't open, to show a notification and act on its buttons (R2, R7). And a person's notifications are theirs alone, inside a house whose other data every member can read (R10).

## R1. One `notifications` module and schema

- **Decision:** a new module `src/modules/notifications` with its own schema `notifications` and five tables (data-model.md):
  - `push_subscriptions`: one person's devices;
  - `queue`: one row per notification for one person. It is both the outgoing queue and the in-app list (decision #7);
  - `deliveries`: one row per notification per device, so a retry never sends twice to a device that already got it (FR-016);
  - `preferences`: a type a person turned off;
  - `quiet_hours`: a person's quiet periods.
- **Who calls whom** (constitution II):
  - **tasks, shopping and finance** call `notifications.enqueue(tx, …)` and `notifications.withdraw(tx, …)` inside their own transaction. So a notification exists if and only if the change saved (architecture.md, "the one queue").
  - **notifications** calls identity's public functions (members' language, the house's adults and time zone). It never imports tasks, shopping or finance, so there is no cycle.
  - **The app layer** joins modules where a screen needs both: the list's "does this still apply?", the action buttons, and Today.
- **Changes from the architecture's sketch** (docs/architecture/data-model.md is updated in this PR):
  - `deliveries` is new;
  - `quiet_hours` holds periods from a day and time to a day and time, not "days of week" (AC-5.3);
  - `queue` stores the type and its values, not finished text (R6).
- **Rationale:** the architecture already has this module and table list; the changes are what the spec's rules need.
- **Alternatives:** notifications inside each module (four copies of the same sending, quiet hours and list); an event bus where modules announce changes and notifications listens (forbidden by constitution II, and it would hide who is notified about what).

## R2. Receiving: a small service worker of our own

- **Decision:** a plain JavaScript file, `public/sw.js`, registered from the app at `/` scope. It does three things and nothing else:
  - shows a notification when a push arrives (`push` event), with its title, text, link and buttons;
  - on a tap, opens or focuses Homi at the link and tells the server the notification was read (`notificationclick`);
  - on a button (Accept, Decline, I'll take it, Done, Paid), posts the action to Homi (R7) and shows the result as a short follow-up notification ("Accepted", "Dana already took it").
  
  There's no offline caching and no `fetch` handler. Pages work exactly as today.
- **Around it:**
  - **Security headers:** the Content Security Policy gains `worker-src 'self'`. `script-src` uses `'strict-dynamic'`, which ignores `'self'`, so without it the browser could refuse the worker.
  - **The request proxy's matcher** leaves `/sw.js` alone, so a signed-out phone still gets the worker file and not the sign-in page.
  - `next.config.ts` serves it with `Cache-Control: no-cache`, so a new version reaches phones on their next visit.
- **Rationale:**
  - Web Push is the one free way to reach an installed web app on iPhone (16.4 and later, home-screen apps only) and Android, and the architecture already chose it.
  - Decision #48 left out a service worker until notifications needed one, and now they do.
  - A hand-written file of about 100 lines is easier to review than a generated one.
- **Alternatives:**
  - A service-worker toolkit such as Workbox or Serwist: built for offline caching, which Homi doesn't do, and a dependency to keep up to date.
  - Firebase Cloud Messaging's SDK: an extra Google service, and it doesn't reach iPhone web apps without Web Push anyway.

## R3. Sending: the `web-push` package

- **Decision:** `web-push` **4.0.0**, pinned exactly. It was published on 2026-11-06, more than 14 days ago (`.npmrc`). It does the Web Push encryption (RFC 8291) and the VAPID signature (RFC 8292) that every push service needs. Server-only.
- **Keys:** a VAPID key pair per environment. `npm run vapid-keys` prints a new pair for you to copy and never writes it to a file. They go in three settings:
  - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`: public, the browser needs it to subscribe;
  - `VAPID_PRIVATE_KEY`: secret, Vercel only;
  - `VAPID_SUBJECT`: the app's https address, as the standard asks.

  `.env.example` lists the names only, and CI's build uses obviously fake values. Production has one pair; Preview (previews and the fixed test address, which share `homi-test`) has another. A subscription belongs to the key it was made with, so the pairs are never mixed.
- **Rationale:** the encryption is exact, standard and easy to get subtly wrong. `web-push` is the standard Node package, used for years. Its four dependencies (`asn1.js`, `http_ece`, `jws`, `https-proxy-agent`) are small and well known. `npm audit` is run when it's added.
- **Alternatives:** our own implementation with Web Crypto (about 200 lines of cryptography to review and keep right); a paid push service such as OneSignal (constitution V).

## R4. When a notification goes out

- **Decision:**
  1. `enqueue` saves the row in the caller's transaction (R1). At that moment it:
     - writes nothing in production while `notifications` is off (AC-7.4);
     - skips the person who caused it (FR-005);
     - skips anyone not an active adult of the house (AC-3.11);
     - sets `deliver_after`:
       - **now**;
       - **when the person's current quiet period ends** (R8);
       - **or no phone notification at all** when they turned the type off (AC-5.2). The row still goes in the list.
  2. Right after the action's transaction commits, the page's server code asks the sender to send that person's due rows (Next.js `after()`). Most notifications go out within seconds (SC-001).
  3. **The sender job**, `notifications-send`, runs every minute through Supabase Cron as the safety net:
     - takes due rows (`deliver_after <= now()`, not sent, not withdrawn), up to 100 at a time;
     - claims them for two minutes with `for update skip locked`, so two runs never take the same row;
     - commits, and only then makes the network calls;
     - records the result per device in `deliveries`.

     It runs its own transactions instead of the registry's one transaction per job, because a database transaction must not stay open across network calls. The job registry gains a second kind of job for this.
  4. **Results per device:**
     - success: `sent_at` on the delivery;
     - push service says the device is gone (404 or 410): the subscription is soft-deleted (AC-1.7);
     - too busy or a server error (429, 5xx): retried after 1, 5, 15 and 60 minutes, then given up with `last_error`.

     The notification counts as sent when every device has a result.
  5. **More than 3 due rows for one person at once** (usually after quiet hours) go out as one summary notification, "<n> new notifications in Homi", which opens the list (AC-5.5). The rows are marked sent.
- **Rationale:** the order of "save, commit, then send" can't send for a change that rolled back, can't lose a notification (the row is saved before anything is sent), and can't send twice to one device (deliveries). Every-minute cron is free on Supabase, and Vercel Hobby's function allowance covers 1,440 calls a day.
- **Alternatives:**
  - Sending inside the action (the change's transaction would wait on Apple or Google, and a failure would undo the change or lose the notification).
  - Vercel Cron (Hobby allows only daily jobs).
  - A queue service (a new service, against constitution V).

## R5. Withdrawing what no longer applies

- **Decision:**
  - Each notification names its subject (`subject_type`: `task`, `event`, `trip`, `bill_period`, `series`; `subject_id`).
  - The module that changes the subject calls `notifications.withdraw(tx, { subject, types })` in the same transaction. Unsent rows of those types get `withdrawn_at` and are never pushed; they stay in the list (AC-5.6, AC-2.7). The moments:
    - **tasks:** a task answered, taken, reassigned, cancelled, done or deleted withdraws its "asked" and "nobody has taken"; done, cancelled or deleted also withdraws its reminder;
    - **shopping:** "not going after all" and finishing the trip withdraw "going shopping";
    - **finance:** confirming a bill payment withdraws "bill waiting".
  - In the list, "does this still apply?" is answered by the app layer when it shows the row. It asks the subject's module for the subject's state now (`tasks.getTaskState`, `finance.getBillPeriodState`, `shopping.getTripState`) and offers the buttons only if they still apply.
- **Rationale:** the module that knows the subject decides, so notifications never reads tasks', shopping's or finance's tables.
- **Alternatives:** the sender checking each subject before sending (notifications would import every module: a cycle); not withdrawing (people woken at 07:00 for a task someone else took at 23:30).

## R6. What a notification says: the type and its values, written when shown

- **Decision:**
  - A row stores its `type`, its values (`params`, JSON: the task's title as it was, the actor's member id, an amount, a date), its link and the buttons it offers.
  - The text is written each time it's shown or sent, in the person's language at that moment, from `messages/he.json` and `en.json` (`notifications.*`). Outside a request it uses next-intl's `createTranslator`. Names come from `identity.getMemberLabels`, so a former or deleted member reads as such (AC-6.2).
  - Dates and times use the app's formatters with the house's time zone (AC-3.10).
  - **The types** (one per catalog row and per personal setting):
    - `task_asked` (Accept, Decline)
    - `task_answered`
    - `task_reminder` (Done for a to-do)
    - `task_unassigned_soon` (I'll take it)
    - `task_comment`
    - `event_reminder`
    - `going_shopping` (Open list)
    - `bill_waiting` (Paid for a fixed bill; Enter amount opens the bill)
  - Plus `test` and `summary`, which have no setting.
- **Rationale:** a person who switches to English sees their list in English. A name changed or erased is shown as it is now. The push payload holds only the finished text, the link, the buttons and the notification's id (AC-7.2).
- **Alternatives:** storing the finished text, which is architecture.md's sketch (the wrong language after a switch, and an erased person's name kept in others' rows).

## R7. Buttons on a notification

- **Decision:**
  - The service worker posts `{ action }` to `POST /api/notifications/<id>/action`, with the person's session cookie (same origin).
  - The route checks:
    - the request comes from Homi's own address (`same-site.ts`);
    - the person is signed in;
    - the notification is theirs;
    - the action is one this type offers.
  - Then it calls the same server function the button in the app calls:
    - `tasks.answerTask` and `tasks.takeTask`, with the status the notification was sent for as the "seen" status, so spec 007's same-moment rules apply (R3 there);
    - `tasks.markDone`;
    - `finance.confirmBillPeriod`.
  - It answers with a short text for the follow-up notification. A refusal (`changed`, already paid) says what happened, and nothing changes (AC-3.8).
  - **Decline** from a notification has no reason.
  - **Done** from a reminder doesn't ask "Did this cost anything?". The question needs the screen, and the task page offers it when the task is next opened. *(Flagged for the owner.)*
  - **Signed out, or the session expired:** the route answers 401, and the worker opens Homi at the link instead, where sign-in leads back to it.
  - **Phones without buttons** (iPhone today): tapping opens the link with `?from=notification`. The page already has the same buttons at the top (AC-3.9).
- **Rationale:** one rule set for every way of acting. Nothing in the notification itself can act without the person's session.
- **Alternatives:** a signed token in the payload that acts without a session (anyone who saw the lock screen could act on it, and tokens to keep and expire).

## R8. Quiet hours

- **Decision:**
  - A period is `start_day` and `start_time` to `end_day` and `end_time`, weekly. Days are 0 (Sunday) to 6; null days mean "every day", and then the times may cross midnight. Examples: every day 22:00–07:00; Friday 17:00 to Saturday 20:00.
  - At most 10 periods per person.
  - One pure function, `rules/quiet.ts`, answers "is this moment quiet for this person, and until when?" in the house's time zone. Overlapping and back-to-back periods count as one stretch. Unit tests cover crossing midnight, the week's end and summer-time changes.
  - Periods that cover the whole week: the function returns "never", and notifications stay in the list only (spec edge case).
  - Changing quiet hours doesn't move rows already waiting. They go out at the time worked out when they were made.
- **Rationale:** one function, easy to test, and the queue only stores a time.
- **Alternatives:** "days of week + start + end" from the sketch (it can't say "Friday evening to Saturday evening"); re-checking quiet hours at send time (the queue would need every person's periods on every run).

## R9. Reminders, the open-pool alert and bills waiting: three jobs

- **Reminders (tasks module, job `tasks-reminders`, every 5 minutes):**
  - `tasks.tasks`, `tasks.events` and `tasks.series` (the template) gain `reminder`: `none`, `at_time`, `hour_before`, `day_before`, `two_days_before` or `week_before` (AC-4.1, AC-4.3).
  - `tasks.tasks` and `tasks.events` also gain `remind_at`, worked out on every save from the date or time, the reminder and the house's time zone. Dates without a time (to-dos, all-day and multi-day events) use 09:00 on the reminder's day (AC-4.4).
  - `reminded_for` keeps the `remind_at` it was sent for. The job sends where `remind_at <= now()` and `remind_at` isn't `reminded_for`, for tasks not Done or Cancelled and rows not deleted. Then it sets `reminded_for`. So a reminder goes once per time, and moving the date to later sends it again (AC-4.7).
  - A reminder whose time has passed when it's saved, or more than a day before the job sees it, is marked as handled without sending. That covers the release itself: AC-4.6's existing rows get their reminder, and the past ones are never sent.
  - Recipients: the task's assignee (none if Open); the event's adult participants (AC-4.2, AC-4.3).
- **House defaults (AC-4.5):**
  - a new table `tasks.house_defaults` (house, task reminder default `day_before`, event reminder default `day_before`);
  - a missing row means the defaults;
  - new tasks, events and series start from it.
- **The open-pool alert (tasks module, job `tasks-unassigned-soon`, hourly):**
  - which tasks: Open, not Done or Cancelled, and due within the next 2 days: an appointment starting within 48 hours, or a to-do due today, tomorrow or the day after, counted from 09:00 like reminders;
  - recipients: every adult;
  - once per task, through the queue's `dedupe_key` (R11).
- **Bills waiting (finance module, job `finance-bills-waiting`, hourly):**
  - `finance.listBillPeriodsStartingToWait(tx, house, today)` returns the periods whose payment date is today in the house's zone. It's a read of what spec 003 already computes, with no new finance table;
  - the job sends from 09:00 house time on that day to every adult, once per period;
  - periods that were already waiting when the feature arrives send nothing.
- **The `going_shopping`, `task_asked`, `task_answered` and `task_comment` notifications** are enqueued by the commands themselves: `setGoing`, the assignment helpers, `answerTask` and `addComment`.
- **Repeating tasks** (AC-3.1, AC-4.8):
  - `task_asked` for a series is keyed `series:<id>:<member>`, so each person is asked once per series until they accept. Rotation follows the same key;
  - each occurrence copies the series' reminder.
- **Rationale:** each module finds its own due things, which is what architecture.md's jobs table already lists. A stored `remind_at` makes the five-minute job one indexed query.
- **Alternatives:**
  - Reminder rows in the queue made ahead of time (every date or time change would rewrite them).
  - One job for everything (notifications would have to read every module's tables).

## R10. Only the person sees their own

- **Decision:**
  - Every table is a household table (`enable_household_table`: house, row level security, audit, soft delete) **plus a restrictive policy** `member_id = platform.current_member_id()` for select, insert and update. A member of the same house can't read another's notifications, devices or settings (AC-7.1).
  - Jobs use the service role as today.
  - **The audit log** is readable by every member of the house (0001). So a restrictive policy on `platform.audit_log` hides rows of `notifications.*` tables unless their `member_id` (before or after) is the reader's. The person's own changes stay audited (AC-7.3), but only they see them.
  - **Devices:**
    - Push endpoints must be on a known push service host: `fcm.googleapis.com`, `*.push.apple.com`, `updates.push.services.mozilla.com`, `*.notify.windows.com`. Anything else is refused, so Homi's server never posts to an address a person made up.
    - A device row records a label worked out from the browser ("iPhone", "Android", "Chrome on Windows").
    - A cookie `homi_device` (http-only, same-site) remembers this device's row for sign-out.
  - **Signing out** (AC-6.3): the sign-out route soft-deletes the device named by `homi_device` before ending the session, and the browser drops its push subscription.
  - **Removed or leaving** (AC-6.1): the remove and leave actions call `notifications.releaseMember(tx, memberId)` with `tasks.releaseMemberTasks`. It withdraws their unsent notifications and soft-deletes their devices. `src/app/removal-callers.test.ts` checks every caller does both. Row level security already hides the house's rows from someone no longer a member.
  - **Erasing an account** of someone in a house isn't built yet: today there's only the written procedure for accounts without a house (privacy.md, account-erasure runbook; spec 007 R10). `notifications.eraseMember(tx, memberId)` removes the person's devices, list, preferences and quiet hours for good (the constitution's one exception to soft delete) and is tested here (AC-6.2). The erasure spec calls it from its one path. Others' notifications that name them already show "deleted member" through `getMemberLabels` (R6). *(Flagged for the owner.)*
- **Rationale:** the house rule alone isn't enough for personal data. The audit log's own policy is the one place that leaks across people.
- **Alternatives:** personal tables without `house_id` (they would miss the house rule and the house's deletion); not auditing personal tables (against constitution III).

## R11. Once means once: `dedupe_key`

- **Decision:** `queue.dedupe_key`, unique per member where set; `enqueue` with a key that exists does nothing. The keys:
  - `task:<id>:unassigned-soon`
  - `reminder:task:<id>:<remind_at>` and `reminder:event:<id>:<remind_at>`
  - `series:<id>:asked`
  - `bill:<id>:<due month>`

  Each job can run twice and add nothing (architecture.md, "every job is idempotent").
- **Rationale:** the database guarantees it, whatever the job does.

## R12. The install and notifications step

- **Decision:**
  - The setup steps gain `notifications`, a personal step like "you" (the check constraint grows, in identity's own migration).
  - It's the last guided step, `/setup/notifications`. It shows:
    - iPhone instructions (Share → Add to Home Screen), shown when the browser isn't the installed app (`display-mode: standalone`) on iOS, with no Allow button (AC-1.2);
    - Android instructions (menu → Install app), also offering Allow at once, since Android allows it in the browser;
    - "Allow notifications", which asks the browser, subscribes, saves the device and sends the test notification (AC-1.3);
    - when the browser refuses or has refused: how to allow it in the phone's or browser's settings (AC-1.4).
  - **When the step counts as done:** the first device saved marks it finished. Turning every device off later doesn't bring it back (AC-1.5 says "until at least one device has notifications on"; this reads it as "until the first time"). *(Flagged for the owner.)*
  - **For existing members** it appears on Today's setup checklist.
- **Rationale:** the same pattern as specs 002, 003 and 005's steps.

## R13. Today

- **Decision:**
  - Today's page (`src/app/(app)/(shell)/page.tsx`) gains the sections of User Story 8, in its order, each read through its module's public function. Each section is shown only when its feature's switch is on (AC-8.9):
    - tasks: `listWaitingForMe` (exists), and new `listToday(tx)`, `listOpenDueSoon(tx)`, `listEventsComingUp(tx, 3)`;
    - shopping: new `listCurrentListCounts(tx)`;
    - finance: the existing waiting and need-payer lists.
  - Empty sections are hidden; all empty shows "Nothing needs you today" (AC-8.7).
  - One column on phones; from 1024 px two, the first holding waiting, today and the open pool (AC-8.8).
  - **"Coming up"** is events starting from tomorrow to 3 days later (today's are in "Today").
- **Rationale:** Today stays a page that only reads, from public functions, as now.

## R14. The bell and the list

- **Decision:**
  - `countUnread(tx)` is read by the frame's layout once per request while `notifications` is released: one indexed count, capped at 10 ("9+"). The bell sits in the top bar on phones and at the top of the sidebar on computers, a new `NotificationBell` component in `@/ui` (AC-2.2).
  - `/notifications` lists the last 90 days, newest first, 30 at a time. Older rows stay in the database, hidden (constitution III: nothing is deleted every day).
  - Opening a row marks it read and goes to its link; "Mark all as read" (AC-2.3–2.5, 2.8).
  - A tap on a phone notification opens the link with `?n=<id>`, and the frame marks it read (AC-2.6).
- **Rationale:** the same "count in the layout" as tasks' waiting count (spec 007, R6).

## R15. Release switch, settings and screens

- **Switch:** `notifications`, a new row off in production, and in `FEATURES` (AC-7.4). It hides:
  - the bell and `/notifications`;
  - the Notifications part of the profile;
  - "Notification defaults" in House settings;
  - the reminder fields in the task and event forms (rows still get the default);
  - the install step;
  - every enqueue.
  
  Today's new sections follow the tasks, shopping and finance switches instead.
- **Personal settings** (`/profile/notifications`):
  - this device on or off and a test (AC-1.6);
  - how many devices;
  - each type on or off (AC-5.1), listing only types whose feature is on;
  - quiet periods, add and remove (AC-5.3).
- **House settings** (`/settings/house/notifications`): the two defaults (AC-4.5).

## R16. Tests and seed data

- Test names start with `008 AC-x.y` (decision #54).
- **pgTAP:** the own-member policies, the audit log's new rule, the push host check, `dedupe_key`, and the reminder columns' checks.
- **Unit tests:** `rules/quiet.ts`, `rules/remind-at.ts` (the summer-time days included), the device label, and the sender's retry plan.
- **Integration:** every catalog row's recipients and "not yourself" (SC-003), withdraw, the jobs run twice, removal, erasure, and isolation between two members of one house and between houses (SC-007). The push service is a fake HTTP server, so tests never call Apple or Google.
- **Playwright** (phone profiles × he/en, and desktop for Today's two columns): the list, the bell, settings, the step, Today. Chromium's notification permission is granted in the test, and the fake push service checks what would have been sent.
- **Real phones** (installing, allowing on iPhone and Android, the buttons, the lock screen) go in docs/pre-production-checks.md, as CLAUDE.md says.
- **Seed** (made up): House A's two adults get notifications of each type, read and unread; a quiet period for the second adult; tasks and events with reminders over the coming week. House B stays empty.
