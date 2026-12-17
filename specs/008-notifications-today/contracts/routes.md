# Contract: routes

Addresses added or changed by spec 008. Earlier route contracts still hold for everything else.

- **Gated:** when `notifications` is off in production, the address answers "page not found", and its links, fields and frame parts aren't shown (AC-7.4). Today's sections follow their own feature's switch (AC-8.9).
- **Member:** signed in with an active membership. Admins and adults alike.

| Route | Who | Gated | Behaviour | Covers |
| --- | --- | --- | --- | --- |
| `/` (Today) | Member | Per section | In order: waiting for my answer (Accept, Decline); Today (appointments and timed events by time, all-day and multi-day events, to-dos due today, my overdue to-dos); open pool due within 2 days (I'll take it); coming up (events in the next 3 days); shopping lists with item counts and "going shopping"; bills waiting and needing a payer; setup checklist. Empty sections hidden; "Nothing needs you today" when all are. One column on phones, two from 1024 px. | AC-8.1–8.9, 1.5 |
| `/notifications` | Member | Yes | The list, newest first, last 90 days, 30 at a time: text, when, unread mark, the buttons that still apply. A row opens its link and marks it read; "Mark all as read". | AC-2.1–2.5, 2.7, 2.8, 3.8 |
| Any page `?n=<id>` | Member | Yes | Opened from a phone notification: marks that notification read (only the person's own). | AC-2.6 |
| Frame | Member | Yes | The bell with the unread count (up to "9+") in the top bar on phones and the sidebar on computers, linking to `/notifications`. | AC-2.2 |
| `/setup/notifications` | Member | Yes | The last guided step: iPhone and Android instructions; "Allow notifications" where it can work; blocked help; "Skip". Done when the first device is saved. | AC-1.1–1.4 |
| `/profile/notifications` | Member | Yes | This device on or off, "Send a test", how many devices; each type on or off (types of released features only); quiet periods (add, remove). | AC-1.4, 1.6, 5.1, 5.3 |
| `/settings/house/notifications` | Member | Yes | Default reminder for new tasks and for new events. | AC-4.5 |
| `/tasks/new`, `/tasks/[id]/edit` | Member | (tasks) | Gain "Reminder" when the task has a date, starting from the house default, when `notifications` is released. | AC-4.1 |
| `/events/new`, `/events/[id]/edit` | Member | (tasks) | Gain "Reminder", the same way. | AC-4.3 |
| `/tasks/[id]?from=notification` | Member | (tasks) | As today; the buttons are at the top. Also `/money` and `/shopping/lists/<id>` links from notifications. | AC-3.9 |
| `/tasks/[id]` of a deleted task | Member | (tasks) | Says the task was deleted, with "Deleted tasks" (where it can be restored), instead of "page not found": a notification about it still opens it as it is now. Another house's task or an unknown id: still "page not found". | AC-2.7 |
| `POST /api/notifications/[id]/action` | Member (session cookie, same site) | Yes | Body `{ action }`. 200 with `{ message }` (done, or what happened instead); 401 signed out; 404 not theirs or unknown; 409 the action no longer applies, with `{ message }`. | AC-3.8 |
| `POST /api/notifications/read` | Member (same site) | Yes | Body `{ id }`: marks one read, from the service worker's tap. | AC-2.6 |
| `/sw.js` | Anyone | No | The service worker (static, `no-cache`, outside the request proxy). | — |
| `POST /api/jobs/notifications-send` | Job secret | No | Sends due notifications (R4). | SC-001, FR-016 |
| `POST /api/jobs/tasks-reminders` | Job secret | No | Enqueues due reminders. | AC-4.2, 4.3, 4.7 |
| `POST /api/jobs/tasks-unassigned-soon` | Job secret | No | Enqueues "Nobody has taken" once per task. | AC-3.3 |
| `POST /api/jobs/finance-bills-waiting` | Job secret | No | Enqueues "Bill waiting" once per period, from 09:00. | AC-3.6 |
| Sign-out route | Member | No | Also turns off this device (`homi_device` cookie). | AC-6.3 |
