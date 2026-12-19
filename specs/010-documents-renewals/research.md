# Research: Documents and renewals

The decisions behind [plan.md](plan.md), checked against the code on `main` on 2026-12-19, after spec 009 and PR #145. Earlier specs' decisions still hold. This file adds what documents and renewals need.

Most of this spec is new data (a `documents` schema) that leans on what tasks and notifications already do. The main risks:
- a document and its renewal task disagreeing about where the renewal stands;
- a task created twice;
- a file read by someone who shouldn't see it.

So:
- documents never wait for tasks to tell them anything: they read their task's state when they need it (R2);
- each document remembers which expiry date its task was made for (R2);
- files sit in their own private bucket, readable only while they are a live document's current file (R7).

## R1. One table for documents, one for snoozes

- **Decision:** a new `documents` schema, owned by the new `documents` module (constitution II already names it), with two household tables:
  - `documents.documents`: one row per document. Its file is three columns on the row (path, original name, size), not a table of its own. A replaced file is simply no longer the row's path; the audit log keeps the old one.
  - `documents.renewal_snoozes`: one row per "remind me later" tap (R6).

  Exact columns: [data-model.md](data-model.md).
- **Who is it for:** `member_id` (→ `identity.members`, composite key, decision #61) or `car_label` (free text, up to 40 characters), or neither. A check refuses both (AC-1.3). Car suggestions are the house's distinct car labels on documents that aren't deleted (AC-1.4); there is no table of cars.
- **ID documents** (`passport`, `id_card`, `licence`): a check refuses a file path on them, so no route around the app can attach one (AC-2.2). The storage rules check the same (R7).
- **Rationale:** the architecture's data model already sketches this one table. A file table would only matter with several files per document, which the owner ruled out (one file per document, spec clarification).
- **Alternatives:**
  - **A `document_files` table:** history of files for free, but every read joins it for one row, and "only one current file" needs its own rule.
  - **A `cars` table:** the spec keeps cars out of scope (a car is a name on a document).

## R2. Where a renewal stands: worked out, never sent back from tasks

- **Decision:** each document keeps two renewal columns:
  - `renewal_task_id`: the task made for its latest renewal;
  - `renewal_for`: the expiry date that task was made for.

  Where the renewal stands is **worked out on every read**, from the document and its task's state, which documents ask tasks for (`tasks.getRenewalTasks`):

  | State | When |
  | --- | --- |
  | **Later** | Today is before the window (expiry minus lead days), and there's no open task for this date. |
  | **Open** | Its task is Open, Waiting or Accepted. |
  | **Waiting for a new date** | Its task is Done and `renewal_for` is still the document's expiry date (AC-5.3). |
  | **Cancelled** | Its task is Cancelled or deleted and `renewal_for` is still the expiry date (AC-5.6). |
  | **Due, no task yet** | Today is inside the window (or past the expiry) and `renewal_for` isn't the expiry date: the next job run, or the save itself, creates one. |

  "Renew soon", "Later" and "Expired" in the list (AC-3.1) group by dates; the state above is the line under each row (AC-3.2).
- **Creating a task:** a document gets a new renewal task exactly when it is inside its window, not deleted, and `renewal_for` is not its expiry date. Creating one sets `renewal_for` to the expiry date in the same transaction, while the document row is locked (`for update`). So a second run, or two saves at once, finds `renewal_for` already set and creates nothing (AC-4.3, SC-001).
- **Renewed:** entering a new date (AC-5.1) changes the expiry date. `renewal_for` now differs, so the next task comes when the new window starts, with no extra step. "Skip" leaves both dates as they were: the state reads "Waiting for a new date".
- **Cancelled:** "Create the renewal task again" (AC-5.6) clears `renewal_for`, so a task is created at once. Restoring a deleted document does the same (AC-6.3).
- **Rationale:**
  - Tasks already change status in many places: the app, a notification's button, removing a member, deleting "from now on". If tasks had to tell documents each time, every one of those paths would need a call into documents, and tasks would need to import documents. Documents already import tasks (to create renewal tasks), so that import would be circular, which the boundaries check forbids.
  - Reading the state means it can't go stale: whatever happened to the task, the document shows it.
- **Alternatives:**
  - **A status column on documents kept in step by tasks:** the circular import above, and a column that's wrong whenever one path forgets.
  - **A database trigger from tasks into documents:** a module's SQL would write another module's schema, against constitution II.

## R3. Renewal tasks are ordinary tasks with two extra columns

- **Decision:** `tasks.tasks` gains:
  - `renewal_document_id` (uuid, null): the document it renews, a plain id. Foreign keys across schemas are allowed only to identity (architecture, boundary rule 2), the same as an expense's link to its task.
  - `renewal_kind` (`renew` / `car_test` / `warranty`, null): which words go before its name.

  Tasks gains five public functions, all called by documents in documents' transaction ([contracts/documents-module.md](contracts/documents-module.md#what-documents-call-in-tasks)):
  - `createRenewalTask`;
  - `syncRenewalTask`: name, due date and for-whom, when the document changes;
  - `finishRenewalTask`: done by an adult, for a direct date change (AC-5.4);
  - `cancelRenewalTask`: when the document is deleted (AC-6.2);
  - `getRenewalTasks` and `listRenewalHistory`: queries.
- **The title is the document's name.** The words before it ("Renew:", "Car test:", "Warranty ends:", AC-4.1) are shown in each person's language from `renewal_kind`, everywhere a task title shows: lists, Today, the calendar, the task page, and notifications. A task's title is stored once for the whole house, and the house's adults may use different languages, so the words can't be stored in it. Renaming the document renames its open task (`syncRenewalTask`).
- **No assignee, due on the expiry date, for-whom the document's member** (AC-4.5), the house's default reminder (spec 008), and created by whoever saved the document or, from the job, by no one, shown as "Homi". Everything else is spec 007's: "I'll take it", assigning, declining, comments, photos, cancelling, the 2-day alert (AC-4.4).
- **Editing a renewal task's title or due date in the task form** is allowed, as for any task. The document's next save sets them back to the document's (`syncRenewalTask`). *(Flagged for the owner, plan item 4.)*
- **Rationale:** the product doc says a renewal "can be assigned like any task", so it is a task, not a look-alike. Two nullable columns keep every existing query, list and notification working unchanged.
- **Alternatives:**
  - **The words stored in the title, in the saver's language:** an English-speaking adult would see "חידוש: ביטוח רכב" forever.
  - **A separate renewals table in tasks:** every list would need a join for two values.

## R4. The `documents-renewals` job: hourly, from 09:00 house time

- **Decision:** one job, `documents-renewals`, hourly at minute 35 (Supabase Cron, migration 0038). In each house, from 09:00 house time on:
  1. **New renewal tasks:** every document whose window has started and that has no task for its expiry date gets one (R2), and all adults get "Renewal coming up" (R5).
  2. **Snoozes:** every snooze whose time has come is sent (R6).

  Each run catches up on everything missed (AC-4.3). It is idempotent: R2's lock for tasks, a `sent_at` for snoozes. In production it does nothing while `documents`, `tasks` or `notifications` is off: tasks need `tasks`, and the notification needs `notifications`.
- **Why hourly, not daily** (the architecture's sketch said daily): snoozes come back at 09:00 house time, and an hourly run means a missed run costs an hour, not a day. Finance's "bills waiting" job works the same way.
- **Why from 09:00:** a renewal window starts at midnight, and "Renewal coming up" at 00:35 would buzz phones of people without quiet hours. Bills waiting already use 09:00 (notifications.md). A document saved by an adult inside its window gets its task and notification at once, whatever the hour (AC-4.2): someone is awake.
- **The house's day:** "today" and 09:00 are in the house's time zone (`todayIn`, `zonedMoment`), so a clock change never creates a task twice: R2's `renewal_for` would refuse it anyway.
- **Alternatives:**
  - **A daily job at a fixed UTC time:** simpler, but 09:00 in Israel moves by an hour with summer time, and a missed day would wait until the next.
  - **Creating every future task ahead, hidden until its window:** tasks would need a "hidden until" status that every list understands.

## R5. "Renewal coming up": a new notification type, sent by documents

- **Decision:** a new type `renewal_coming_up`, in spec 008's catalog:
  - **Who:** every adult of the house (`identity.listAdults`), except the adult whose save created the task, by spec 008's rule that nobody is notified about their own action. From the job there's no actor, so everyone gets it. *(Flagged, plan item 2.)*
  - **What:** the document's name with its kind's words, its expiry date, and whose it is (a member's name or the car), so "Renew: Passport (Noam), expires 14/08".
  - **Buttons:** `take`, `snooze_day`, `snooze_week` (R6). A notification carries at most 3; these are 3. A snooze button is left out when it would come back on or after the expiry date (AC-9.5).
  - **Subject:** the renewal task (`task`, its id), so spec 008's "I'll take it" works unchanged from the phone and from the list (AC-9.2). Tapping opens `/tasks/<id>` (AC-9.1).
  - **Once:** `dedupeKey` `renewal:<task id>:coming-up`.
  - **Personal settings:** "Renewals", shown only while `documents` is released (`typeFeature`, AC-9.6).

  Documents sends it (it knows the document's name and owner) by calling `notifications.enqueue` in its own transaction.
- **Taken back when it stops applying:** tasks' `withdrawAsking` and `withdrawAll` (spec 008, R5) gain `renewal_coming_up` in their lists. Taking or assigning the task withdraws unsent ones, and so do done, cancelled and deleted (AC-9.4). Tasks only names the type; it doesn't learn anything about documents.
- **Migration 0037:** `notifications.is_type` gains `renewal_coming_up`; the queue's `actions` check gains `snooze_day` and `snooze_week`.
- **Alternatives:**
  - **Tasks sends it from `createRenewalTask`:** tasks would need the document's name and owner passed in, only to write a text that is about the document.
  - **Reusing `task_unassigned_soon`:** its text says "due within 2 days", and turning one off would turn off both.

## R6. Snoozes: a row per tap, sent by the same job

- **Decision:** "Remind me tomorrow" and "Remind me in a week" are two new notification buttons, `snooze_day` and `snooze_week`, that act from the phone and from the list like "Paid" and "I'll take it" (spec 008, `act-core.ts`).
  - **The button's action:** the app layer calls `documents.snoozeRenewal(tx, taskId, days)`. That adds a `renewal_snoozes` row for the caller, task and time: **09:00 house time, 1 or 7 days from today**. A person's earlier unsent snooze for the same task is replaced, so tapping "tomorrow" after "in a week" means tomorrow.
  - **Refused when it no longer applies**, by spec 008's rule that a button does nothing and Homi says what happened: the task has been taken ("Dana has it"), done, cancelled, deleted, or the time would fall on or after the expiry date (AC-9.5).
  - **Coming back:** the job (R4) sends each due snooze as a **new** `renewal_coming_up` to that person only, with the buttons that still fit and the dedupe key `renewal:<task id>:snooze:<snooze id>`. So it's new and unread in their list (AC-9.7). Then it sets `sent_at`. A snooze whose task now has an assignee, is done, cancelled or deleted, or whose document is deleted, gets `sent_at` without a notification (AC-9.4). Quiet hours and turning "Renewals" off apply through `enqueue`, as always (AC-9.6).
  - **Only the owner of a snooze reads or writes it:** a restrictive `member_id = platform.current_member_id()` policy, as notifications' own tables have (spec 008, R10).
- **Why not snooze inside notifications:** a notification row shows in the list the moment it's added (the list orders by `created_at`), so one added now "for tomorrow" would show today. A general "snooze any notification" would change the list and the sender for every type; the spec asks only for renewals (Out of Scope).
- **Alternatives:**
  - **A `not_before` on the queue, hidden from the list until then:** changes spec 008's list, count, live updates and sender for one type.
  - **Snoozes in tasks:** they're about the document's renewal notification, which documents sends.

## R7. Files: their own private bucket, readable only while current

- **Decision:**
  - **One private bucket, `documents`**: 3 MB limit; `application/pdf`, `image/webp` and `image/jpeg` only, so the bucket itself refuses anything else.
  - **Path:** `<house id>/documents/<document id>/<random>.<pdf|webp|jpg>`, a new name each upload. Files are only added, as photos are (architecture, Files).
  - **Photos are made smaller on the phone** by spec 002's `resize.ts`, at 1600 px under 300 KB, as task photos are. A PDF is sent as it is.
  - **On the server:** at most 3 MB, a known type, and a PDF must start with `%PDF-`; checked before upload (Zod) and again by the bucket.
  - **Upload rule** `documents.may_upload_file(name)`: the caller is an active member of the path's house, the document exists there and isn't deleted, and it isn't an ID document (AC-2.2).
  - **Read rule** `documents.may_read_file(name)`: the caller is an active member of the house, **and the path is the current file of a document that isn't deleted**. A replaced or removed file, the file of a deleted document, or one dropped when the type changed to an ID document, can't be read by anyone through the app (AC-2.3, AC-6.4). It stays in storage, unreadable, until erasure (R10).
  - **Served at `/document-files/<path>`:** a route like `/photos/<path>`, reading with the person's session. Every file gets `X-Content-Type-Options: nosniff` and `Cache-Control: private, max-age=31536000, immutable`. A PDF also gets `Content-Security-Policy: sandbox` (it can't run script in Homi's name) and `Content-Disposition: inline` with the original file name, so it opens in the browser's own viewer (AC-8.2).
- **Storage budget:** the free plan's 1 GB is shared with photos. At most 3 MB a document, so about 300 documents with large PDFs before it fills; a household has tens. The speed and storage note in the release notes records the house's usage at release.
- **Backups:** like photos, files aren't in the nightly backup in phase 1 (decision #57). The database rows are; a file lost in a Supabase failure would show as "file missing". *(Flagged, plan item 5.)*
- **Alternatives:**
  - **The `photos` bucket:** its 300 KB limit and image-only types are its protection; widening it would weaken photos.
  - **Signed URLs from Supabase:** a link that works for anyone who has it until it expires, against "never by a lasting link" (AC-8.2), and the page would load from another site (decision #57, `img-src 'self'`).

## R8. The link to a recurring bill

- **Decision:** `recurring_expense_id` on the document, a plain id (cross-schema rule). Documents never read finance's tables:
  - **Choosing a bill:** the form offers `finance.listBills` (live bills, not ended).
  - **Saving:** documents checks the id with a new small finance query, `finance.getBillLinks(tx, ids)`, which answers, for each id, its name, amount per payment and whether it is live (not deleted, not ended). An id that isn't a live bill of the house is refused (`bill-not-found`).
  - **Showing:** each document read asks `getBillLinks` for its bill. A bill that is deleted or ended simply isn't shown, and comes back if the bill is restored, with nothing to clear or restore (AC-6.5).
  - **The bill's page** shows its documents through `documents.listForBill(tx, billId)`, composed in the page (architecture boundary rule 4). Finance doesn't learn about documents.
- **Alternatives:** clearing the link when a bill ends would need finance to call documents (a circular import) and would lose the link when the bill is restored.

## R9. "Renewed until?" and "Did this cost anything?" in the task page

- **Decision:** both questions are asked by the app layer after `markDone` succeeds, as spec 007's `CostDialog` already is:
  1. If the task has a `renewal_document_id`, the dialog asks **"Renewed until?"** (a date, and "Skip"). Save calls `documents.recordRenewal(tx, documentId, newDate)`, which refuses a date on or before the current expiry date (spec edge case) and otherwise sets it.
  2. Then **"Did this cost anything?"** as before, unless `documents.isLinkedToBill(tx, documentId)` says the document has a live bill (AC-5.2).
- **From a notification's "Done"** (a renewal task's reminder): neither is asked (spec 008, R7). The document then shows "Waiting for a new date" (AC-5.7).
- **A direct date change** on the document while its task is open (AC-5.4): `updateDocument` calls `tasks.finishRenewalTask(tx, taskId)` when the new date's window hasn't started, or `syncRenewalTask` with the new due date when it has (AC-4.6). Neither asks about cost.
- **Two adults at once:** the second `markDone` is refused by spec 007's row lock (`changed`), so they're never asked for a date.

## R10. Erasing a member's documents

- **Decision:** `documents.eraseMember(tx, memberId)` for the one erasure path, like `notifications.eraseMember` (spec 008), run as the service role:
  - removes for good the documents whose `member_id` is that person, and the person's snoozes, with their audit entries (as migration 0029 does for notifications);
  - returns the documents' file paths, current and past (from the audit log), so the erasure path deletes those files from the bucket with the service role.

  Renewal tasks stay, anonymised by tasks' own erasure rules; their `renewal_document_id` then points at nothing, and they show without the link. The account-erasure runbook gains the step (AC-8.5).
- **Removing a member** (not erasing) changes nothing in documents: their documents stay and show "former member" (AC-8.4), as expenses do.

## R11. Release switch and navigation

- **Decision:** a new switch, `documents`, off in production (migration 0035), added to `FEATURES`. Documents are released only when `documents` **and** `tasks` are on. Without tasks there's nothing to renew with (AC-8.6). The bill link and the bill page's documents also need `finance`.
  - **While off:** no Documents in navigation (spec 006 `navigation.ts`, after Events in the house's items, ui-ux.md), `/documents*` and `/document-files/*` answer "page not found", no Renewals on Today, the job does nothing, "Renewals" isn't in personal settings, and bills show no documents.
  - **Not in quick add** ("+"), as the spec leaves out.

## R12. The documents list: one read, grouped in the page

- **Decision:** `documents.listDocuments(tx, filters)` reads the house's documents that aren't deleted (filters by member, car and type in SQL), then asks tasks for their current tasks in one call (`getRenewalTasks(ids)`: status, assignee, deleted). It then works out each one's state (R2) and group (AC-3.1) in a pure function, `rules/renewal-state.ts`, unit-tested on every state and boundary: the window's first day, the expiry day, the day after. Today's Renewals section (AC-7.1) is the same list's "Renew soon" and "Expired" rows whose renewal isn't done.
- **Speed:** two indexed queries per screen, for tens of documents. The speed script (`scripts/measure-speed.ts`) gains Documents (SC-004).

## R13. Seeded test data

- **Decision:** `scripts/seed-documents.ts`, run by `npm run seed`. House A gets documents of every type in every state:
  - renew soon with the task taken;
  - renew soon in the open pool, with a snooze;
  - later;
  - expired;
  - waiting for a new date;
  - cancelled;
  - one with a PDF and one with a photo (small files made by the script, no personal data);
  - one linked to the seeded yearly car insurance bill;
  - a kid's passport.

  House B gets one document, for isolation tests. Names are made up; no numbers that look like real IDs.
