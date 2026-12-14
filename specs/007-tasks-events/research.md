# Research: Tasks, events and calendar

Decisions behind [plan.md](plan.md), checked against the code on `main` on 2026-12-14 (after specs 003, 005 and 006, and PR #113). The decisions of earlier specs still hold; this file adds only what tasks, events and the calendar need. No new dependency and no new service.

Three things are new here. Tasks change hands between people, so two phones can act on the same task at once (R3). Repeating tasks make rows ahead of time from a rule (R5). And marking a task done can lead into money (R9).

## R1. Tables: one `tasks` schema for tasks, series, events and their parts

- **Decision:** a new `tasks` schema (the module `tasks` owns events and the calendar too, as architecture.md's module table says) with ten household tables: `series`, `series_rotation`, `series_acceptances`, `tasks`, `task_for_whom`, `comments`, `task_photos`, `events`, `event_participants`, `event_photos` (data-model.md).
  - **Changes from the architecture's sketch** (docs/architecture/data-model.md is updated in this PR):
    - No reminder columns: the spec has no reminder field (AC-1.1, AC-6.1); the notifications spec adds them with a default for every row.
    - No `source` / `source_id` on tasks for renewals: the documents spec adds them when renewal tasks exist (constitution V).
    - `task_files` / `event_files` become `task_photos` / `event_photos`: only photos exist in this spec. Files such as PDFs come with documents, which decides then whether they share these tables.
    - Rotation is its own table (`series_rotation`: series, member, position) instead of an array, so each member is a composite foreign key inside the house (decision #61) and a removed member can be taken out with one update.
    - `comments` instead of `task_comments`, since the schema already says "tasks".
  - **Inside the house:** every reference between these tables, and to `identity.members`, is a composite foreign key on `(house_id, id)` (decision #61).
- **Rationale:** the product's words, one module per schema (constitution II), and nothing stored that this spec doesn't use.
- **Alternatives:** a separate `events` module (the architecture puts events in `tasks`, and the calendar reads both); reminder columns now with no screen (data that nothing sets or reads).

## R2. Statuses and what moves a task between them

- **Decision:**
  - One pure function, `src/modules/tasks/rules/status.ts`, says which action is allowed from which status and what the task becomes. Every command uses it; its unit tests list every pair of status and action (FR-002).
  - The database checks that status and assignee agree whatever the code does: Open has no assignee; Waiting and Accepted have one; Done and Cancelled may have one or not (`tasks.tasks` check constraint).
  - **"Not done after all"** (AC-1.7) needs the status from before: `status_before_done` is set when a task is marked done and cleared when it's undone.
  - **Declined** (AC-2.4, AC-2.5): `declined_by` and `decline_reason` are set when the assignee declines and cleared when someone takes or assigns the task, so "Declined by <name>" shows only until then.
  - **Who asked** (AC-2.1): `assigned_by`, set whenever the assignee changes.
  - **Done by** (AC-1.6): `done_by` and `done_at`; any adult may mark any task done.
- **Rationale:** one place for the rules is easier to review than checks spread over ten commands, and the database check stops a bug from leaving a task in no list (SC-003).
- **Alternatives:** a status-history table (the audit log already keeps every change); a database state-machine trigger (harder to read and test than a TypeScript table).

## R3. Two people acting on the same task at once

- **Decision:**
  - Every command that changes a task first locks its row (`select … for update`).
  - Actions that depend on the status (take, accept, decline, mark done, not done after all, cancel) send the status the person saw. If it has changed since, nothing is saved and the person is told what happened: "Dana just took this task", "This task was given to someone else", and so on (`TaskError` code `changed`, with the current status and who). That covers both edge cases in the spec: the first "I'll take it" wins, and accepting a task that was just reassigned is refused.
  - Editing the fields (title, date, description…) follows "the later save wins", as the spec says. A field edit that also changes the assignee is a status change and is checked like the others.
- **Rationale:** the lock makes the check and the change one step, so two takes can't both pass; sending the seen status needs no version column.
- **Alternatives:** a version number on every row (more to carry through every form, and field edits would refuse each other for no reason); no check (two people could both think they took a task).

## R4. Dates and times

- **Decision:**
  - **A to-do** has `due_on` (a date, no time).
  - **An appointment** has `starts_at` and an optional `ends_at` (`timestamptz`, in UTC). The form takes a date, a start time and an end time in the house's time zone; the module turns them into UTC with the house's zone and checks that the end is after the start on the same day there (AC-3.1). The database checks `ends_at > starts_at`.
  - **An event** has a `kind`: `slot` (`starts_at`, optional `ends_at`, same day), `all_day` (`start_on`), or `days` (`start_on` and `end_on`, end after start). A check constraint makes each kind use only its own columns.
  - **"Overdue"** (AC-1.11) is worked out when shown: a to-do whose `due_on` is before today in the house's zone (`todayIn`, spec 003) and that isn't Done or Cancelled. Nothing stores it.
  - Shown as day/month/year and 24-hour time with the existing formatting helpers (AC-3.2).
- **Rationale:** an appointment is a moment, so UTC with the house's zone around it (constitution III); a to-do's due date and an all-day event are calendar days, so dates, which don't move when summer time changes.
- **Alternatives:** storing local date and time strings (every comparison would need the zone anyway); one `when` JSON column (the database couldn't check it).

## R5. Repeating tasks: real rows 60 days ahead, later dates worked out

- **Decision:**
  - **The rule** lives on `tasks.series`: frequency (`daily`, `weekly`, `monthly`, `yearly`), interval (every N), weekdays (weekly), month day or "nth weekday" (monthly), the end (never, until a date, after a count), the first date, and the template (title, type, description, location, start and end time, for whom).
  - **The dates** come from one pure function, `rules/occurrences.ts`: given a rule and a range of dates in the house's zone, it returns the dates. A month without the day ("the 31st", "the fifth Tuesday") has no date (spec edge case). Its unit tests are SC-004's proof, around summer-time changes too.
  - **Occurrences are real `tasks` rows**, made up to 60 days ahead (data-model.md's sketch, AC-9.2):
    - when a series is saved, in the same transaction;
    - by a daily job, `tasks-occurrences`, for every house, which adds the dates that have come inside the 60 days. A unique index on `(series_id, occurs_on)` means a second run adds nothing (idempotent, architecture.md).
  - **Further ahead than 60 days**, the calendar works out the dates from the same rule and shows them faded, marked as repeating. Tapping one opens the series' next real occurrence, which shows the rule (AC-5.5). They are not in the task lists. *(Flagged for the owner: see plan.)*
  - **Rotation** (AC-9.4): the `n`-th occurrence of the series goes to the member at position `n mod k` among the `k` members still in the rotation, so a swap ("just this one", AC-9.5) never shifts the order. An occurrence starts as Accepted if that member has accepted the series (`series_acceptances`), otherwise Waiting. With no one left in the rotation it starts Open.
  - **Accepting one occurrence** (AC-9.3) adds the member's acceptance of the series and makes all their Waiting occurrences of it Accepted, in the same transaction.
  - **"Just this one"** (AC-9.6) changes the one row and sets `detached = true`.
  - **"From now on"** ends the old series the day before (`ends_on`) and starts a new series from that occurrence with the new rule and template, copying the acceptances (architecture.md). The later occurrences that aren't detached, and aren't Done or Cancelled, move to the new series:
    - if the rule's dates didn't change, they're updated in place, keeping their status and assignee;
    - if the dates changed, they are soft-deleted and the new series makes its own.
    - A detached occurrence stays as it is, even on a date the new rule no longer has. *(Flagged for the owner.)*
    - Past occurrences never change.
  - **Deleting** (AC-9.7): "just this one" soft-deletes the row; "from now on" ends the series and soft-deletes its later occurrences that aren't Done or Cancelled, stamped with the same `deleted_at`, so "Deleted" shows them as one item and restoring brings back the same rows and reopens the series.
- **Rationale:** real rows give every occurrence its own status, assignee, comments and photos (AC-9.2) with no special cases in the lists. The architecture's 60 days keeps the table small. Working out later dates for the calendar only reads the rule, so a page never writes while reading (as in decision #70).
- **Alternatives:**
  - Only real rows, nothing past 60 days: the calendar would show a weekly task stop after two months, which looks like it ended.
  - Rows a year or more ahead: a daily task makes 365 rows, and every "from now on" rewrites them all.
  - Only worked-out dates, a row when something happens: every list, count and filter would mix two kinds of task.
  - An `rrule` library: the rules here are a small subset, and our own function with its tests is easier to check than a dependency's (constitution V).

## R6. Lists, filters and the menu count

- **Decision:**
  - One query, `listTasks(view, filters)`, serves "My tasks", "Open pool", "All tasks" and "Done" (AC-4.1, AC-4.3). Filters travel in the address (`?assignee=&for=&status=&type=`), so Back and a shared link keep them.
  - **Order** (AC-4.2): when it's due, soonest first: the appointment's start, or the to-do's due date at the start of that day in the house's zone. Undated to-dos come last, newest first. "Done" is newest first by when it was done or cancelled.
  - "Waiting for my answer" is a separate small query shown above "My tasks" (AC-2.2).
  - **The menu count** (AC-2.2) is `countWaitingForMe`, read by the frame's layout once per request when `tasks` is released. It's one indexed count.
  - Indexes: `(house_id, status)`, `(house_id, assignee_id, status)`, `(house_id, due_on)`, `(house_id, starts_at)`; enough for 500 tasks (spec edge case) with no paging. "Done" pages by 50, like shopping's history.
- **Rationale:** the same shape as money's and shopping's lists; nothing new to learn or review.
- **Alternatives:** a view or a materialised list per tab (four queries doing the same thing); a live count through Realtime (spec 005's channel) — the count only needs to be right when a page loads, before notifications exist.

## R7. The calendar, drawn with our own components

- **Decision:**
  - `getCalendar(from, to)` returns the tasks (not Cancelled), events, and worked-out repeating dates (R5) in the range, each with its colour: the assignee's member colour, or neutral with "Open" (AC-5.2).
  - Two new components in `@/ui`:
    - **`CalendarWeek`**: on a phone, the seven days as a list, each day with its bars (all-day and multi-day events), its to-dos, then the timed items in time order with their time. From 1024 px, the seven days side by side. The week starts on Sunday (AC-5.1).
    - **`CalendarMonth`**: a month grid; each day shows up to two items and "+N more", which opens the day's full list in a bottom sheet (AC-5.6); multi-day events are bars across their days, broken at the week's edge.
  - Laying items out (which bar goes on which row, how many fit) is a pure function, `rules/calendar-layout.ts`, with unit tests, so the components only draw.
  - The view and the date are in the address (`/tasks/calendar?view=month&date=2026-12-01`); previous, next and "Today" are links.
- **Rationale:** the two views are simple grids; a calendar library would bring its own styles, left/right layout and a dependency to keep up to date, against constitution V and VI.
- **Alternatives:** FullCalendar or react-big-calendar (heavy, their own styles, RTL needs work); a seven-column week on phones (each column about 50 px wide: titles can't be read).

## R8. Comments and photos

- **Decision:**
  - **Comments** (AC-7.1, AC-7.2) are rows in `tasks.comments` with `edited_at`. Only the author edits or deletes their comment: checked in the module and by a row-level security policy for update, on top of the house rule. Deleting is a soft delete with no "Undo" in the spec; the row stays for the audit log.
  - **Photos** (AC-7.3, AC-7.4) use the existing private `photos` bucket (decision #57), with two new path shapes:
    - `<house id>/tasks/<task id>/<random id>.<webp|jpg>`
    - `<house id>/events/<event id>/<random id>.<webp|jpg>`
  - They are shrunk on the phone to 1600 px on the longest side, like a cover photo, so a photo of a broken tap stays readable; under 300 KB as always.
  - **Who may store or read them:** the tasks module adds its own path functions (`tasks.photo_house`, `tasks.may_read_photo`, `tasks.may_upload_photo`) and two storage policies next to identity's, rather than changing identity's functions (each module touches only its own schema). Uploading needs the task or event to exist in the house and not be deleted.
  - **At most 10** photos per task or event: a trigger on `task_photos` and `event_photos` refuses the 11th that isn't deleted, and the module checks first for a friendly message.
  - **Removing** a photo soft-deletes its row (with "Undo"); the file stays, as every photo in Homi does (architecture.md, "Files").
  - The app serves them through `/photos/<path>` as today; `src/lib/photos/paths.ts` learns the two new shapes.
- **Rationale:** one bucket, one serving route and one resizing path for every photo in Homi; nothing new to secure.
- **Alternatives:** a second bucket (a second set of rules for the same thing); extending `identity.photo_house` (identity would need to know about tasks' rows).

## R9. "Did this cost anything?"

- **Decision:**
  - After "Mark done" succeeds, the task's page shows a dialog with "Yes" and "No", only when `finance` is released (AC-8.1, AC-8.5). "No" closes it.
  - "Yes" goes to money's existing new-expense page with `?task=<id>&back=/tasks/<id>`. The page asks the tasks module for the task (`getTaskForExpense`: title, assignee, whether it exists in the house) and prefills money's form: the description is the title; the category is Home maintenance (`finance.findDefaultCategory("home_maintenance")`), or the house's first visible category; the payer is the assignee, or the person marking it done when there is none; the date is today (AC-8.2). The form carries the task id in a hidden field.
  - **Saving:** the money page's action reads the task again through `tasks.getTaskForExpense` and calls `finance.createExpense(tx, input, { source: "task", sourceId })`. The source is a third argument that only server code passes, never a form field, so nobody can make up a link. Finance never imports tasks. Leaving the form creates nothing (AC-8.3).
  - **The links:** the expense page shows "came from: task", linking to `/tasks/<id>` while `tasks` is released, as it does for shopping trips. The task page reads its expenses from money (`finance.listExpensesBySource("task", [id])`), so it always shows the expense as it is now, including "deleted in money" (AC-8.4). Nothing on the task stores the expense.
  - A task done, undone and done again asks again; if both answers were Yes, the task lists both expenses. *(Flagged for the owner.)*
- **Rationale:** the same pattern as shopping (decision #69): money stays the only place amounts live, and the app layer joins the two modules.
- **Alternatives:** a tasks-side `expense_id` column (a copy that goes stale when the expense is deleted in money); creating the expense in the tasks module (it would have to know money's rules).

## R10. Removing a member, kids and erasure

- **Decision:**
  - The remove and leave actions call `tasks.releaseMemberTasks(tx, memberId)` before `identity.removeMember` / `identity.leaveHouse`, in the same transaction, as they already do for `finance.endIncomeOf` (decision #60). It makes the member's Waiting and Accepted tasks Open with no assignee, and takes them out of every rotation (AC-10.3). The existing check in `src/app/removal-callers.test.ts` is extended so no caller forgets it.
  - Their name stays on comments, past tasks and events: lists name people through `identity.getMemberLabels`, which already marks "former member".
  - A deleted kid profile stays in "for whom" and participants, shown as "former member" the same way (spec edge case).
  - **Account erasure** isn't built yet (privacy.md). Its path will need to treat the tasks tables (comments stay with "deleted member", photos stay): the data model lists the columns that name a person, for that spec.
- **Rationale:** identity can't call tasks (tasks uses identity), so the action composes them, as for money.
- **Alternatives:** a database trigger on members (business rules spread into triggers across modules).

## R11. Release switch, menu and quick add

- **Decision:**
  - One switch, `tasks`, added to `FEATURES` and as a row by migration 0017, off in production (AC-10.4).
  - Menu: **Tasks** after Today and before Money (AC-4.5), with the waiting count; **Events** with the house's items (AC-6.5). The calendar is a tab inside Tasks.
  - Quick add ("+"): **Task** (`/tasks/new`) and **Event** (`/events/new`), with `?back=` as money's (AC-1.5, FR-021).
  - The task form opens with the title focused and the type, date and assignee on the first screen; the rest ("for whom", description, repeat, event) below (AC-1.5, SC-001).
- **Rationale:** the same switch mechanism as every feature; events without the calendar or the calendar without events make little sense (spec Assumptions).

## R12. Tests and seed data

- **Decision:**
  - Test names start with `007 AC-x.y` (decision #54).
  - pgTAP for every table rule (status and assignee agree, event kinds, photo limit, comment author, composite keys).
  - Integration tests for every command, including the two "at the same moment" edge cases run in parallel transactions, and isolation and role tests over every table and command (SC-005, SC-006).
  - Unit tests for `status.ts`, `occurrences.ts` and `calendar-layout.ts`.
  - Playwright on phone profiles in Hebrew and English; the calendar also at desktop size, since its layout changes at 1024 px.
  - **Seed** (`scripts/seed-tasks.ts`, made-up data): House A gets open, waiting, accepted, done and cancelled tasks, appointments over the next two weeks, a timed, an all-day and a multi-day event with a guest, a weekly repeating task with rotation between the two adults, and a done task with an expense. House B gets nothing, for the isolation tests.
