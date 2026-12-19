# Feature Specification: Documents and renewals

**Feature Branch**: `010-documents-renewals/spec`

**Created**: 2026-12-19

**Status**: Approved and merged 2026-12-19 (PR #145); planned in [plan.md](plan.md)

**Input**: User description: "Spec 010: Documents and renewals (Phase 1, milestone 3), as described in docs/product/documents.md, plus the rules it relies on in the other product docs (notifications, money, tasks, privacy, ui-ux). Builds on spec 003 (money), 007 (tasks and events), 008 (notifications and Today) and fits the spec 006 app frame. Behind a release switch."

**Sources**: [documents.md](../../docs/product/documents.md) (what goes in, item fields, ID documents, turning into a task), [tasks.md](../../docs/product/tasks.md) (to-dos, open pool, statuses, "Did this cost anything?"), [notifications.md](../../docs/product/notifications.md#catalog) ("Document about to expire: via its renewal task"), [ui-ux.md](../../docs/product/ui-ux.md#today-screen) (Documents in navigation; "Later: upcoming renewals" on Today), [finance.md](../../docs/product/finance.md#recurring-expenses) (recurring bills), [houses-and-members.md](../../docs/product/houses-and-members.md#roles) (roles, removing a member), [privacy.md](../../docs/product/privacy.md) (what Homi stores, erasing an account), [00-overview.md](../../docs/product/00-overview.md#how-the-domains-connect) ("Document nearing expiry → Tasks"), [architecture.md](../../docs/architecture/architecture.md#files) (files, scheduled jobs, `tasks.createRenewalTask()`), [data-model.md](../../docs/architecture/data-model.md#documents) (`documents`), [spec 003](../003-money/spec.md), [spec 006](../006-app-shell/spec.md), [spec 007](../007-tasks-events/spec.md), [spec 008](../008-notifications-today/spec.md), [constitution](../../.specify/memory/constitution.md).

## Overview

Today the household remembers expiry dates in their heads, in a calendar placeholder, or not at all: the car's annual test (טסט), the car and home insurance, passports before a trip, driving licences, warranties on the fridge. Something lapses unnoticed about once a year, and it's always expensive. This spec adds:

- a **Documents** part of the app: a list of everything in the house that expires, each with its name, type, whose it is (a member or a car), its expiry date, notes, an optional file (a policy PDF, a warranty receipt) and an optional link to a recurring bill;
- **ID documents** (passports, ID cards, driving licences) that keep only the expiry date, never a scan;
- a **renewal task** for each document: a to-do due on the expiry date that appears in the open pool **30 days** before, and is taken, assigned, reminded and done like any task;
- a **"Renewal coming up" notification** to every adult when a renewal task appears, with "I'll take it", "Remind me tomorrow" and "Remind me in a week";
- **entering the new expiry date** when the renewal is done, so the next renewal comes on its own when its time comes;
- **upcoming renewals on Today**, the section ui-ux.md left for documents.

**Actors**

- **Adult**: an admin or adult member. Both see, add, change and delete the house's documents, and handle renewal tasks like any task ([roles](../../docs/product/houses-and-members.md#roles)).
- **Kid**: no login in phase 1. A kid can be the member a document belongs to (their passport), but sees nothing.
- **Product owner**: approves the spec and the plan and tests the finished feature on a preview link.

## Clarifications

### Session 2026-12-19

- Q: Which part of milestone 3 is spec 010? → A: Documents and renewals (product owner, 2026-12-19).
- Q: Which files can a document have? → A: One file per document: a PDF up to 3 MB, or a photo made smaller on the phone like task photos. (AC-1.5, FR-012)
- Q: Should anyone be told when a renewal task first appears, 30 days ahead? → A: Yes, with "Remind me tomorrow" and "Remind me in a week" (product owner). Read as: every adult gets one notification when it appears, with "I'll take it" and the two snooze buttons; a snooze brings it back to that person only, while nobody has taken the task. (User Story 9)

Everything marked *(default assumed; confirm or change)* is a proposed answer the product docs don't give.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Adding a document (Priority: P1)

An adult opens Documents and taps "Add". They choose the type "Insurance", name it "Car insurance", choose the car "Mazda 3", set the expiry date 31/03/2027, attach the policy PDF from their downloads, and link it to the recurring bill "Car insurance". They save. The document is in the list with "Expires 31/03/2027".

**Why this priority**: Without documents there's nothing to renew; it's the smallest piece that's useful on its own (one place to look up "when does the insurance end?").

**Independent Test**: On a preview link, add one document of each type, with and without a member, a car, a file, notes and a linked bill, and see each in the list with its details.

**Acceptance Scenarios**:

1. **AC-1.1** — **Given** an adult in Documents, **When** they add a document with a name, a type and an expiry date and save, **Then** it is in the house's documents list with those details. Name, type and expiry date are required.
2. **AC-1.2** — **Given** the type list, **When** an adult chooses a type, **Then** the choices are: insurance, warranty, car test, driving licence, passport, ID card, other ([data-model.md](../../docs/architecture/data-model.md#documents)), in the member's language.
3. **AC-1.3** — **Given** a document, **When** an adult says whose it is, **Then** they can choose one member of the house (kids included), or a car, or neither ("the house"); not both. *(at most one of the two: default assumed; confirm or change)*
4. **AC-1.4** — **Given** a car, **When** an adult enters it, **Then** it is a short free-text name (for example "Mazda 3"), and names already used for the house's other documents are offered as suggestions, so the same car is written the same way. There is no separate list of cars to manage. *(free text with suggestions: default assumed; confirm or change)*
5. **AC-1.5** — **Given** a document that isn't an ID document, **When** an adult attaches a file, **Then** it is saved with the document and any adult of the house can open it from the document. A document has at most one file: a PDF of up to 3 MB, or a photo (from the camera or the camera roll) made smaller on the phone as task photos are (spec 007). Any other type or a larger PDF is refused with a message saying what's allowed.
6. **AC-1.6** — **Given** a document, **When** an adult adds notes, **Then** they are saved and shown on the document (for example the policy number or the agent's phone).
7. **AC-1.7** — **Given** the house's recurring bills (spec 003), **When** an adult links a document to one, **Then** the document shows the bill (name and amount) and opens it, and the bill shows the document and opens it ([documents.md](../../docs/product/documents.md#item-fields): "the car insurance policy and its yearly payment"). Only bills that aren't deleted or ended can be chosen. *(a link shown both ways: default assumed; confirm or change)*
8. **AC-1.8** — **Given** a document with a renewal lead time, **When** it is added, **Then** its lead time is 30 days, and an adult can change it per document from 1 to 180 days (a passport may need 90). *(changeable per document: the data model has it; the range is a default assumed; confirm or change)*
9. **AC-1.9** — **Given** an expiry date in the past, **When** an adult saves the document, **Then** it is saved and shown as expired (AC-3.2), and its renewal task is created at once (AC-4.2).

---

### User Story 2 - ID documents keep only the expiry date (Priority: P1)

An adult adds Noam's passport: type "Passport", member Noam, expiry 14/08/2028. There's no place to attach a file, and the form says why: "For your safety, Homi keeps only the expiry date of ID documents, never a scan."

**Why this priority**: A product rule about sensitive data ([documents.md](../../docs/product/documents.md#item-fields)); it must hold from the first document.

**Independent Test**: On a preview link, add a passport, an ID card and a driving licence and see no file field; automated tests prove the server and the storage rules refuse a file for them.

**Acceptance Scenarios**:

1. **AC-2.1** — **Given** the types passport, ID card and driving licence (the **ID documents**), **When** an adult adds or edits one, **Then** there is no file field, and a short line explains that Homi keeps only the expiry date of ID documents. *(driving licence counts as an ID document: default assumed; confirm or change)*
2. **AC-2.2** — **Given** an ID document, **When** anyone tries to save a file for it by any route (a crafted request, a direct upload to storage), **Then** it is refused, checked by the app and by the database or storage rules.
3. **AC-2.3** — **Given** a document with a file, **When** an adult changes its type to an ID document, **Then** Homi says the file will be removed, and on saving, the file is no longer linked to the document or readable by anyone in the app. *(default assumed; confirm or change)*
4. **AC-2.4** — **Given** an ID document's notes, **When** an adult types in them, **Then** a hint says not to write the document's number there. Homi doesn't check what's typed. *(a hint only: default assumed; confirm or change)*

---

### User Story 3 - The documents list (Priority: P1)

An adult opens Documents. At the top, "Renew soon": the car test, expiring in 12 days, with its renewal task taken by Dana. Under it, everything else by expiry date: car insurance (March), the fridge warranty (June), Noam's passport (2028). Last year's warranty is under "Expired". They filter by Noam and see only his passport and ID card.

**Why this priority**: The list is where the household looks things up and sees what's coming; the renewal tasks are only useful if their documents are easy to find.

**Independent Test**: On a preview link with seeded documents in each state, check the list's groups, order, filters and each row's details.

**Acceptance Scenarios**:

1. **AC-3.1** — **Given** the house's documents, **When** an adult opens Documents, **Then** they are grouped as "Renew soon" (inside their renewal window, not yet expired), "Later" (expiry after the window) and "Expired", each sorted by expiry date, soonest first; "Expired" is last, most recently expired first. *(groups and order: default assumed; confirm or change)*
2. **AC-3.2** — **Given** a document, **When** its row is shown, **Then** it shows its name, type, whose it is (member's name and colour, or the car), its expiry date and how far away it is ("in 12 days", "expired 3 days ago"), and, while a renewal task is open, who has it or "open pool". The state is written in words, not only shown by colour.
3. **AC-3.3** — **Given** the list, **When** an adult filters by member, car or type, **Then** only matching documents are shown; the filters can be combined and cleared.
4. **AC-3.4** — **Given** no documents, **When** Documents is opened, **Then** it explains in one line what Documents is for and offers "Add".
5. **AC-3.5** — **Given** a document, **When** an adult opens it, **Then** they see all its fields, its file (if any), its linked bill (if any), its current renewal task (if any) with a link to it, and its past renewals (each with the expiry date it renewed and who did it). *(past renewals shown: default assumed; confirm or change)*
6. **AC-3.6** — **Given** a phone and a computer, **When** Documents is shown, **Then** it is one column on phones, and on computers (1024 px and wider) the list and the open document sit side by side, as money's screens use the width (spec 006).

---

### User Story 4 - A renewal task appears in the open pool (Priority: P1)

Thirty days before the car test expires, "Car test: Mazda 3" appears in the open pool, due on the expiry date. Dana taps "I'll take it". Her usual reminder comes the day before it's due. If nobody had taken it, every adult would have been told two days before it was due.

**Why this priority**: This is the reason for the feature: an expiry turned into a task with an owner, so nothing lapses unnoticed ([documents.md](../../docs/product/documents.md#turning-into-a-task)).

**Independent Test**: On a preview link, add a document expiring in 31 days, run the renewals job by hand (or wait a day) and see no task; move the date to 30 days and run it again, and see one open-pool to-do due on the expiry date; run it again and see still one.

**Acceptance Scenarios**:

1. **AC-4.1** — **Given** a document whose renewal window starts today (its expiry date minus its lead time, in the house time zone), **When** the daily renewals check runs, **Then** one to-do is created: no assignee (so it is in the open pool), due on the expiry date, titled by type ("Renew: Car insurance", "Car test: Mazda 3", "Warranty ends: Fridge"), with a link to the document, and created by Homi rather than by a member. *(titles: default assumed; confirm or change)*
2. **AC-4.2** — **Given** a document that is saved already inside its window or already expired, **When** it is saved, **Then** its renewal task is created at once, not the next day.
3. **AC-4.3** — **Given** the renewals check, **When** it runs twice, or a day was missed, **Then** each document has at most one open renewal task, and a document whose window started on a missed day gets its task on the next run.
4. **AC-4.4** — **Given** a renewal task, **When** it exists, **Then** it is a to-do like any other (spec 007): it can be taken, assigned, declined, reassigned, commented on, given photos, and cancelled; it gets the house's default reminder (spec 008) and the "due within 2 days with no assignee" alert to all adults ([tasks.md](../../docs/product/tasks.md#open-pool)). Besides these, the task's first appearance notifies every adult (User Story 9).
5. **AC-4.5** — **Given** a renewal task, **When** it is shown in a task list, on Today or on the calendar, **Then** it is marked as a renewal and links to its document; its for-whom is the document's member, when there is one. *(for-whom from the document's member: default assumed; confirm or change)*
6. **AC-4.6** — **Given** an open renewal task, **When** an adult changes the document's expiry date to another date whose window has already started (an earlier date, or a slightly later one), **Then** the task's due date moves with it (and its reminder, spec 008).

---

### User Story 5 - Renewed: entering the new expiry date (Priority: P1)

Dana renews the car test and marks the task done. Homi asks "Renewed until?", she enters 30/11/2027 and saves. The document now expires on 30/11/2027, the done task is in its past renewals, and no new task appears until 31/10/2027, 30 days before the new date.

**Why this priority**: Without it, every renewal leaves a stale date behind and the next year's renewal never comes ([documents.md](../../docs/product/documents.md#turning-into-a-task)).

**Independent Test**: On a preview link, mark a renewal task done, enter a new date, and check the document; mark another done and skip the date, and see the document ask for it; change a document's date directly while its task is open and see the task done.

**Acceptance Scenarios**:

1. **AC-5.1** — **Given** an adult marking a renewal task done, **When** it is saved, **Then** Homi asks "Renewed until?" with a date field and "Skip"; a date after the old expiry date updates the document's expiry date, and the next renewal task is created when the new window starts (AC-4.1).
2. **AC-5.2** — **Given** "Did this cost anything?" (spec 007, User Story 8), **When** a renewal task is marked done, **Then** it is asked after the new date, as for any task, unless the document is linked to a recurring bill: then it isn't asked, since the bill already brings the payment. *(skipped when linked to a bill: default assumed; confirm or change)*
3. **AC-5.3** — **Given** a renewal task done with "Skip", **When** the document is shown, **Then** it says "Renewed? Enter the new expiry date" with a way to enter it, in the list and on the document, until a new date is entered; no new renewal task is created for the old date.
4. **AC-5.4** — **Given** a document with an open renewal task, **When** an adult changes its expiry date directly to a date whose window hasn't started yet (the renewal was done without the task), **Then** the open task is marked done by that adult, recorded as renewed with the new date, without asking "Did this cost anything?". *(default assumed; confirm or change)*
5. **AC-5.5** — **Given** a renewal task marked done by mistake, **When** an adult taps "Not done after all" (spec 007, AC-1.7), **Then** the task goes back as spec 007 says, and the document's expiry date stays as entered; an adult changes it on the document if needed. *(default assumed; confirm or change)*
6. **AC-5.6** — **Given** a renewal task that is cancelled, **When** the document is shown, **Then** it says its renewal was cancelled, by whom, and offers "Create the renewal task again"; no new task is created for the same expiry date on its own. *(default assumed; confirm or change)*
7. **AC-5.7** — **Given** a "Done" button on a renewal task's reminder notification, **When** it is used, **Then** the task is done as from the app, without asking for the new date (as "Done" from a reminder doesn't ask "Did this cost anything?", [notifications.md](../../docs/product/notifications.md#catalog)); the document then asks for it as in AC-5.3.

---

### User Story 6 - Changing and deleting documents (Priority: P2)

The household sold the old car. An adult deletes "Car insurance: Fiat", and its open renewal task is cancelled with it. They edit the fridge warranty's notes. Everything they did is in the house's history, and the Fiat's insurance can be restored if it was deleted by mistake.

**Why this priority**: Documents change and go away; without it the list fills with stale items and their tasks keep coming.

**Independent Test**: On a preview link, edit every field of a document, delete one with an open renewal task and see the task cancelled, restore it and see a task again if it's inside its window.

**Acceptance Scenarios**:

1. **AC-6.1** — **Given** a document, **When** an adult changes any field and saves, **Then** the change is saved and in the house's audit log with who changed what.
2. **AC-6.2** — **Given** a document, **When** an adult deletes it, **Then** it is soft-deleted: gone from the list and Today, can be restored for the usual undo time and from "Deleted documents", and its open renewal task is cancelled in the same change. *(cancel the open task: default assumed; confirm or change)*
3. **AC-6.3** — **Given** a deleted document, **When** an adult restores it, **Then** it is back in the list, and if it is inside its window or expired, a new renewal task is created at once (AC-4.2).
4. **AC-6.4** — **Given** a document's file, **When** an adult replaces or removes it, **Then** the document shows the new file or none; the old file is kept, like other files in Homi, but no longer shown ([architecture.md](../../docs/architecture/architecture.md#files): files are only added, never replaced or deleted).
5. **AC-6.5** — **Given** a linked bill that is deleted or ended (spec 003), **When** the document is shown, **Then** the link is gone and the document is otherwise unchanged; restoring the bill brings the link back. *(default assumed; confirm or change)*

---

### User Story 7 - Upcoming renewals on Today (Priority: P2)

Today shows "Renewals: Car test (Mazda 3), in 12 days, Dana; Noam's passport, in 25 days, open pool". Tapping one opens its document.

**Why this priority**: ui-ux.md left this part of Today for documents; it's small, and the documents list covers the same ground.

**Independent Test**: On a preview link with documents inside and outside their windows, check Today's section against Documents' "Renew soon"; finish all renewals and see it hidden.

**Acceptance Scenarios**:

1. **AC-7.1** — **Given** documents inside their renewal window or expired, whose renewal isn't done, **When** an adult opens Today, **Then** "Renewals" lists them soonest first, each with its name, whose it is, how far away the expiry is, and who has its renewal task or "open pool", opening the document. Expired ones say so first. *(default assumed; confirm or change)*
2. **AC-7.2** — **Given** no such documents, **When** Today is shown, **Then** the section is hidden (spec 008 AC-8.7).
3. **AC-7.3** — **Given** Today's order (spec 008 AC-8.8), **When** this section is shown, **Then** it comes right after "Coming up" (things ahead together), in the second column from 1024 px. *(place: default assumed; confirm or change)*
4. **AC-7.4** — **Given** a renewal task due within 2 days with no assignee, **When** Today is shown, **Then** it also appears in Today's open-pool section with "I'll take it", as any task does (spec 008 AC-8.4).

---

### User Story 8 - Only the house's adults see its documents (Priority: P1)

Documents, their files and their renewal tasks belong to the house: only its adults see them, and nothing of a document leaves the house.

**Why this priority**: House isolation is a constitution rule (III), and documents hold some of the most personal data in Homi.

**Independent Test**: Automated isolation and role tests for the table and the files; on a preview link, House B's adult sees nothing of House A's documents or files, even with a copied file address.

**Acceptance Scenarios**:

1. **AC-8.1** — **Given** a house's documents and their files, **When** anyone who isn't an active adult of that house tries to read or change them (by the app, by a copied file address, or directly against the database or storage), **Then** it is refused, checked by the app and by the database and storage rules.
2. **AC-8.2** — **Given** a document's file, **When** it is opened, **Then** it is served through Homi's own address with the person's session, never by a public or lasting link, and the browser keeps it only privately (as photos, [architecture.md](../../docs/architecture/architecture.md#files)).
3. **AC-8.3** — **Given** a renewal task's notifications (reminder, open-pool alert), **When** they are sent to a phone, **Then** they carry only the task's title and due date, never the document's notes, file or anything else (spec 008 AC-7.2).
4. **AC-8.4** — **Given** a member who is removed or leaves the house, **When** documents are shown, **Then** documents that were theirs stay, shown as "former member", and their renewal tasks follow spec 007's rules for open tasks.
5. **AC-8.5** — **Given** a member who erases their account ([privacy.md](../../docs/product/privacy.md#what-erasing-removes)), **When** the erasure is done, **Then** documents that were theirs (their passport, their driving licence) are removed for good with their files, since only they need them; renewal tasks already done stay, anonymised as the erasure rules say. *(removed, not anonymised: default assumed; confirm or change)*
6. **AC-8.6** — **Given** production with the `documents` release switch off, **When** anyone uses Homi, **Then** there is no Documents in navigation, no Documents pages (they say "page not found"), no linked documents on bills, no renewals check, no Renewals on Today; on previews and locally the switch is on. Documents also need the `tasks` switch; the link to bills also needs `finance`.

---

### User Story 9 - Told when a renewal comes up, and "remind me later" (Priority: P1)

Thirty days before the car test, both adults get "Car test: Mazda 3 expires on 30/11. Renew it?" with "I'll take it", "Remind me tomorrow" and "Remind me in a week". Dana is busy and taps "Remind me in a week"; Yossi does nothing. A week later only Dana gets it again, and this time she taps "I'll take it". Yossi gets nothing more about it: the task has an owner.

**Why this priority**: Without it, a renewal in the open pool is silent for 28 of its 30 days, and the point of the 30 days is to start early (product owner, 2026-12-19).

**Independent Test**: On a preview link, add a document that enters its window, see the notification in both adults' lists, snooze it for tomorrow as one adult and move the clock or run the job by hand; see it come back to that adult only; take the task as the other and see the snoozed one not come back.

**Acceptance Scenarios**:

1. **AC-9.1** — **Given** a renewal task that has just been created with no assignee (AC-4.1, AC-4.2), **When** it is created, **Then** every adult of the house gets one "Renewal coming up" notification with the document's name, its expiry date, and the buttons "I'll take it", "Remind me tomorrow" and "Remind me in a week"; tapping the notification itself opens the renewal task.
2. **AC-9.2** — **Given** that notification, **When** an adult taps "I'll take it", **Then** they take the task as with "I'll take it" in the app (spec 007); if someone else took it first, nothing changes and Homi says who has it ([notifications.md](../../docs/product/notifications.md#catalog)).
3. **AC-9.3** — **Given** that notification, **When** an adult taps "Remind me tomorrow" or "Remind me in a week", **Then** the same notification comes back to that adult only, at 09:00 house time the next day or 7 days later; the other adults are not affected. They can snooze again each time it comes back.
4. **AC-9.4** — **Given** a snoozed renewal notification, **When** its time comes and the task has an assignee, is done or cancelled, or its document was deleted, **Then** it isn't sent; it stopped applying (as notifications that stop applying during quiet hours, [notifications.md](../../docs/product/notifications.md#preferences-and-quiet-hours)).
5. **AC-9.5** — **Given** a snooze that would bring it back on or after the expiry date, **When** the buttons are shown, **Then** that button isn't offered ("Remind me in a week" disappears in the last 7 days, "Remind me tomorrow" on the last day). *(default assumed; confirm or change)*
6. **AC-9.6** — **Given** spec 008's preferences and quiet hours, **When** a renewal notification is sent or comes back, **Then** it follows them like any other: it can be turned off per person as "Renewals" (still in the list), waits for quiet hours, and appears in personal settings only while this feature is released. The "due within 2 days with no assignee" alert still comes as for any task (AC-4.4), whatever was snoozed.
7. **AC-9.7** — **Given** the notification list (spec 008), **When** a renewal notification comes back after a snooze, **Then** it shows as new and unread in that adult's list, and the snooze buttons work there as on the phone (a button acts as the same button in the app). *(default assumed; confirm or change)*
8. **AC-9.8** — **Given** a renewal task created already assigned (a document restored or created again by an adult who assigns it at once), **When** it is created, **Then** only spec 007's assignment notification is sent, not "Renewal coming up". *(default assumed; confirm or change)*

---

### Edge Cases

- **A document added with an expiry date today**: inside its window and not yet expired; its task is created at once, due today.
- **Expiry date changed to an earlier date** while no task is open, bringing it inside its window: its task is created at once (AC-4.2).
- **Lead time changed**: a longer lead time that puts today inside the window creates the task at once; a shorter one doesn't withdraw a task already open. *(default assumed; confirm or change)*
- **Renewed until a date that's already inside the new window** (a short renewal): the next task is created at once.
- **"Renewed until?" with a date on or before the old expiry date**: refused, with a message; the task stays done.
- **A renewal task deleted rather than cancelled** (spec 007): treated as cancelled (AC-5.6).
- **A renewal task taken out of the open pool and declined**: back to the open pool, as any task.
- **Both adults snooze**: each gets it back on their own day; the first to tap "I'll take it" stops the other's.
- **A snooze across quiet hours**: it waits until they end, as any notification.
- **Two adults finishing the same renewal task at once**: the first wins; the second is told it's already done (spec 007), and isn't asked for a date.
- **The house's time zone and summer time**: the window starts at the start of the day in the house time zone (Asia/Jerusalem); the daily check doesn't create a task twice around a clock change.
- **A kid's document**: shown with the kid's name and colour; the kid is the renewal task's for-whom; adults handle it.
- **A document whose member was removed**: still renewed; its task has no for-whom member.
- **The `tasks` switch off in production but `documents` on**: not allowed; documents stay hidden until both are on (AC-8.6).
- **A very old expired warranty**: stays under "Expired" until an adult deletes it; it has no open task after its renewal was done, skipped or cancelled.

## Requirements *(mandatory)*

### Functional Requirements

**Documents**

- **FR-001**: Adults MUST be able to add, view, change, delete and restore the house's documents, each with a name, a type, an expiry date, at most one owner (a member or a car), notes, an optional file (not for ID documents), an optional linked recurring bill and a renewal lead time (default 30 days).
- **FR-002**: ID documents (passport, ID card, driving licence) MUST never have a file: no file field, and any attempt to save one refused by the app and by the database or storage rules.
- **FR-003**: Documents MUST be listed by renewal state (renew soon, later, expired) and expiry date, filterable by member, car and type, with each document's state in words.

**Renewals**

- **FR-004**: Each document MUST get one to-do renewal task, in the open pool and due on its expiry date, when its renewal window starts (expiry date minus lead time in the house time zone), or at once if it is saved inside the window or already expired; never more than one open renewal task per document.
- **FR-005**: The renewals check MUST run daily, be safe to run twice, and catch up after a missed day.
- **FR-006**: Renewal tasks MUST behave as ordinary to-dos for taking, assigning, reminders, alerts, comments and cancelling, and link to their document.
- **FR-007**: Marking a renewal task done MUST ask for the new expiry date; a later date updates the document so the next renewal comes on its own; skipping it MUST leave the document asking for the date.
- **FR-017**: When a renewal task is created in the open pool, every adult MUST get one "Renewal coming up" notification with "I'll take it", "Remind me tomorrow" and "Remind me in a week"; a snooze MUST bring it back to that adult only, at 09:00 house time, and only while the task still has no assignee and isn't done or cancelled.
- **FR-008**: Changing a document's expiry date MUST move its open renewal task's due date while the new date's window has started, or mark the task done when the new date's window hasn't started yet.

**Connections**

- **FR-009**: A document MAY be linked to one recurring bill; the link MUST be shown and followable from both sides while both exist.
- **FR-010**: Today MUST show upcoming and overdue renewals while there are any.

**Shared rules**

- **FR-011**: Documents MUST be a house table with `house_id`, row level security, audit columns and the audit log, and soft delete; only the house's active adults may read or change documents and their files, enforced by the app and by the database and storage rules, with isolation tests.
- **FR-012**: A document MUST have at most one file, a PDF of up to 3 MB or a photo made smaller on the phone; files MUST be private to the house and served only through Homi with the person's session.
- **FR-013**: All new screens and texts MUST be in Hebrew and English, mobile-first, built from the shared components (`@/ui`), inside the app frame of spec 006, with logical start/end layout.
- **FR-014**: The feature MUST sit behind its own release switch (`documents`), which also needs `tasks`: off in production until the product owner approves it, on locally and on previews.
- **FR-015**: Free tiers only: files MUST stay within the storage plan's limits; no paid service.
- **FR-016**: Erasing an account MUST remove the documents that belonged to that person, with their files, through the one erasure path ([privacy.md](../../docs/product/privacy.md#erasing-your-account)).

### Key Entities

- **Document**: something the house keeps that expires. Name, type, owner (a member, a car name, or neither), expiry date, renewal lead time, notes, an optional file (never for ID documents), an optional linked recurring bill, its current renewal task, and whether it is waiting for a new expiry date after a renewal. Soft-deleted.
- **Renewal**: a to-do in tasks that belongs to a document and one expiry date; done, cancelled or open. Past renewals of a document are its done renewal tasks with the expiry date each renewed.
- **Renewal snooze**: that one adult asked to be reminded of one renewal task again, and when (09:00 house time, tomorrow or in a week).
- **Document file**: a stored file of a document, private to the house; replaced files are kept but no longer shown.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Over the automated tests, every document gets exactly one open renewal task on the first day of its window (or at once when saved inside it), and never a second for the same expiry date.
- **SC-002**: An adult adds a document with a name, type, owner and date in under 30 seconds, and with a file in under 60 seconds.
- **SC-003**: An adult answers "when does X expire, and who is handling it?" from the documents list in under 10 seconds.
- **SC-004**: Documents opens, and saves a change, within the speed targets (ui-ux.md: under 1 second 9 times out of 10).
- **SC-008**: Over the automated tests, a snoozed renewal notification comes back to the adult who snoozed it, and only to them, at the time chosen, and never once the task has an owner.
- **SC-005**: After the household's first year with Homi, no tracked document lapsed without a renewal task having been in the open pool or assigned for at least its lead time.
- **SC-006**: The isolation tests prove zero cross-house or non-adult access to documents and their files, and zero files stored for ID documents.
- **SC-007**: 100% of the acceptance scenarios in this spec are covered by an automated test and a manual test step.

## Out of Scope

- **Reading the expiry date from a file or photo** (scanning a policy): not in the product docs.
- **A list of cars as its own thing** (plate, model, mileage): a car is a name on a document (AC-1.4).
- **Files on tasks and events other than photos** (a doctor's referral PDF): tasks.md lists them, but spec 007 left them "with documents"; this spec adds files to documents only. *(default assumed; confirm or change)*
- **Snoozing other notifications** (task reminders, the open-pool alert, bills): only the renewal notification has "Remind me tomorrow" and "Remind me in a week" in this spec.
- **Documents in the weekly digest**: the digest spec.
- **Quick add of a document from "+"**: ui-ux.md lists expenses, tasks, events and shopping items. *(default assumed; confirm or change)*
- **Receipt photos on expenses**: phase 2.
- **Export of documents** (Google Sheets export): phase 2.

## Assumptions

- **Who handles documents**: admins and adults alike, as with tasks and money; nothing about documents is admin-only.
- **The data model** already lists `documents` (name, type, member, car label, expires on, file path, notes, recurring expense, lead days, current renewal task); the plan confirms or adjusts it, and adds whatever renewal columns tasks need ([data-model.md](../../docs/architecture/data-model.md#tasks): "Renewal columns come with documents").
- **Modules**: documents are the `documents` module; the renewals check calls `tasks.createRenewalTask()` ([architecture.md](../../docs/architecture/architecture.md#boundary-rules)); the link to a bill is a call to finance's public functions, never its tables. Where tasks must tell documents that a renewal task was done or cancelled, the plan decides how, within the boundary rules.
- **"Did this cost anything?"** keeps spec 007's prefill (Home maintenance) for renewal tasks; a smarter category by type is not in this spec.
- **Files** are kept out of the nightly backup in phase 1, as photos are (decision #57), unless the plan finds a free way to include them; the plan records the choice.
- **Every "default assumed" point** in this spec (one owner at most, cars as free text, the bill link both ways, lead time per document and its range, driving licence as an ID document, the type change dropping the file, the notes hint, the list's groups and order, past renewals on the document, task titles, for-whom from the document, skipping "Did this cost anything?" for linked bills, a direct date change finishing the task, "Not done after all" keeping the date, cancelled renewals not coming back on their own, deleting a document cancelling its task, a removed bill dropping the link, Today's section and its place, snooze buttons hidden near the expiry date, a snoozed notification shown as new, no "Renewal coming up" for a task created already assigned, an erased member's documents removed, a shorter lead time not withdrawing a task, files on tasks left out, no quick add) is proposed here; the product docs don't say. Confirm or change.
- **Release switches**: `documents` is new and needs `tasks`; the bill link needs `finance`; the "Renewal coming up" notification and the task's reminders need `notifications`.
- **Product documents** updated with this spec: documents.md (ID documents defined, one file per document, the lead time, the notification when a renewal comes up, "Renewed until?", what happens on cancel, delete and a direct date change), ui-ux.md (Today's Renewals section and its place), notifications.md (the "Renewal coming up" row, its snooze buttons and the "Renewals" preference), privacy.md (documents and their files in what Homi stores; documents in what erasing removes), each with a change-log line.
- **Seeded test data** gains, for House A, documents of every type in every state (renew soon with a task taken, renew soon in the open pool, later, expired, waiting for a new date, cancelled), one with a file and one linked to a yearly bill; House B gets one document for isolation tests.
- **Workflow**: tasks for this spec follow the per-task routine, or `/batch-tasks` when the product owner calls it.
