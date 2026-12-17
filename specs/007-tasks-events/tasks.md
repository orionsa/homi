---
description: "Tasks for spec 007 — Tasks, events and calendar"
---

# Tasks: Tasks, events and calendar

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/routes.md](contracts/routes.md), [contracts/tasks-module.md](contracts/tasks-module.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution IV). Every acceptance criterion of this spec appears in the name of at least one automated test, with the spec number first: `"007 AC-1.3 the first take wins"` (decision #54). `npm run check:ac` requires a criterion's test once a ticked task lists it under **Covers**, and every criterion once all tasks are ticked. No manual-only exceptions are expected.

**Organization**: one task = one pull request on branch `007-tasks-events/<task-id>` into `main`, or a batch of consecutive tasks when the product owner calls `/batch-tasks` (constitution 3.0.0). Phases follow the plan's build order: the database, the module's first rules and the components first (no screens, safe in production without the switch), then the user stories. Most stories are split into a module task (functions and integration tests) and a screens task, so each pull request stays reviewable. User Story 10 (only the house's adults) is built into every task and checked across everything in T021.

**Story order**: the plan's build order, not strictly by priority: events (US6) come before the calendar (US5) so the calendar is built once with everything it shows, and "Did this cost anything?" (US8, P2) comes before comments and photos (US7, P3).

**"(… part)" in Covers**: the task builds and tests that part of the criterion; a later task finishes it. The test it adds already carries the criterion's id.

**Release switch**: every new page calls `requireReleased("tasks")` and every action checks it, from T006 on; links, the menu entries, the waiting count and the quick-add kinds check `isReleased("tasks")` (FR-020). "Did this cost anything?" also needs `finance` (AC-8.5). Locally and on previews every switch is on.

**How to read a task**: the checklist line says what and where; the indented block says what must be merged first (**Blocked by**), which acceptance criteria it covers, the files, its own acceptance criteria, its tests, and the steps you run before ticking the pull request's checklist.

---

## Phase 1: Setup

No setup task: the plan (PR #115) and this list are the setup. Nothing new to install.

---

## Phase 2: Foundational (database, module rules, components)

**Purpose**: the tables and their rules, the module's status rules and member removal, and the four UI pieces. No screens; nothing visible in production.

**Independent test**: `npm run test:db && npm run test:integration && npm run test:unit` pass, including the new `007 AC-…` tests.

- [x] T001 Add the tasks schema, its rules and the `tasks` switch in supabase/migrations/0017_tasks.sql
  - **Blocked by**: none (the plan, PR #115, is merged)
  - **Covers**: AC-10.1 (database part), AC-10.2 (database part)
  - **Files**: supabase/migrations/0017_tasks.sql, supabase/tests/tasks.test.sql, src/lib/db/types.ts (regenerated with `npm run db:types`), src/lib/release.ts (`FEATURES` gains `tasks`) and its test, tests/integration/isolation.test.ts (every new table), tests/integration/fixtures.ts and tests/e2e/fixtures.ts (clean-up of tasks rows; one row in every new table for isolation), docs/architecture/data-model.md and architecture.md (change log, only if anything differs from the plan)
  - **Acceptance criteria**:
    - Schema `tasks` with `series`, `series_rotation`, `series_acceptances`, `tasks`, `task_for_whom`, `comments`, `events`, `event_participants` (the photo tables come in T016), each through `platform.enable_household_table`, each with `unique (house_id, id)`, and `grant usage` as for shopping; the schema stays off Supabase's REST API (decision #34).
    - Field rules exactly as in [data-model.md](data-model.md): `series.frequency`, `series.interval`, `series.weekdays`, `series.month_day`, `series.month_week`, `series.month_weekday`, `series.starts_on`, `series.ends_on`, `series.end_count`, `series.type`, `series.start_time`, `series.end_time`, and the series checks; `series_rotation.position`; `series_acceptances` unique per member; `tasks.type`, `tasks.title`, `tasks.description`, `tasks.location`, `tasks.due_on`, `tasks.starts_at`, `tasks.ends_at`, `tasks.status`, `tasks.assignee_id`, `tasks.decline_reason`, `tasks.status_before_done`, `tasks.done_at`, `tasks.done_by`, `tasks.cancelled_at`, `tasks.series_id`, `tasks.occurs_on`, `tasks.occurrence_number`, `tasks.detached`, and the tasks checks; `task_for_whom` unique; `comments.body`, `comments.edited_at`; `events.title`, `events.kind`, `events.starts_at`, `events.ends_at`, `events.start_on`, `events.end_on`, `events.location`, `events.note`, and the kind check; `event_participants.member_id`, `event_participants.guest_name` and the "exactly one" check.
    - The indexes of data-model.md, including unique `(series_id, occurs_on)` among undeleted rows.
    - Composite foreign keys on `(house_id, id)` for every reference between these tables and to `identity.members`.
    - `comments`: an update policy that lets only the author's own member row change a comment, on top of the house rule.
    - `platform.release_switches` row `tasks`, off.
  - **Tests**: pgTAP (supabase/tests/tasks.test.sql): each check constraint (status and assignee agree; to-do and appointment columns; event kinds; participant member or guest; series rule shapes), each composite key refuses a row pointing into the other house ("007 AC-10.1 …"), the comment author policy, and "007 AC-10.2 a tasks change is in the audit log". Integration "007 AC-10.1 a member of House A can't read or change House B's tasks rows" over every new table (read, insert, update, soft delete). The convention test passes for every new table; release.test.ts finds the `tasks` row.
  - **How to test manually**: `npm run db:reset && npm run test:db`: passes. In local Supabase Studio, the `tasks` schema has the eight tables and the switch `tasks` is off.

- [x] T002 Start the tasks module: errors, schemas, status rules, and releasing a removed member's tasks
  - **Blocked by**: T001
  - **Covers**: AC-10.3 (module part)
  - **Files**: src/modules/tasks/{index.ts,errors.ts (+ test),schemas.ts (+ test),current.ts}, src/modules/tasks/rules/status.ts (+ status.test.ts), src/modules/tasks/commands/releaseMemberTasks.ts, src/app/(app)/(shell)/members/actions.ts and profile/actions.ts (call `releaseMemberTasks` before `removeMember` / `leaveHouse`, after `endIncomeOf`), src/app/removal-callers.test.ts (checks `releaseMemberTasks(` too), messages/he.json, messages/en.json (`TaskError` messages), tests/integration/tasks-removal.test.ts, docs/architecture/architecture.md (module structure: tasks' first code, change log), scripts/check-boundaries config only if the new module needs listing
  - **Acceptance criteria**:
    - `TaskError` with the codes of [contracts/tasks-module.md](contracts/tasks-module.md), each with a translated message; database refusals become `refused` without internals.
    - `schemas.ts`: Zod pieces for `data-model.md` `tasks.title`, `tasks.description`, `tasks.location`, `tasks.decline_reason`, `comments.body`, `events.title`, `events.location`, `events.note`, `event_participants.guest_name`, and the series rule fields.
    - `current.ts`: `requireMember` as in finance and shopping.
    - `rules/status.ts`: `nextStatus` and `allowedActions` exactly as data-model.md's "Status changes" table (research R2).
    - `releaseMemberTasks(tx, memberId)`: the member's Waiting and Accepted tasks become Open with no assignee; their rotation rows are soft-deleted; Done and Cancelled tasks, comments and "for whom" are unchanged (research R10).
  - **Tests**: unit: every pair of status and action in status.test.ts (allowed ones give the table's result, the rest refuse). Integration "007 AC-10.3 a removed member's waiting and accepted tasks go back to the open pool and they leave every rotation" (also for leaving the house); the removal-callers test fails if a caller forgets `releaseMemberTasks`.
  - **How to test manually**: `npm run test:unit -- status && npm run test:integration -- tasks-removal`: pass.
  - **As built**: error codes follow finance's and shopping's: `not-allowed` and `invalid` instead of the plan's `refused`. The page buttons come from `allowedButtons(task, callerId)`. "Not done after all" opens the task when its assignee has left since (status.ts). A series whose fixed assignee leaves gets no assignee, so its later occurrences start open.

- [x] T003 [P] Add TaskRow and PhotoGrid to src/ui/components/
  - **Blocked by**: none
  - **Covers**: AC-4.4 (component part)
  - **Files**: src/ui/components/TaskRow.tsx (+ TaskRow.test.tsx), src/ui/components/PhotoGrid.tsx (+ PhotoGrid.test.tsx), src/ui/index.ts, src/app/dev/ui/sections/TasksSection.tsx (gallery), messages/*.json, tests/e2e/gallery.spec.ts, docs/architecture/ui-components.md (components table, change log)
  - **Acceptance criteria**:
    - **TaskRow**: title, a to-do or appointment icon, when it's due, the assignee's chip in their colour or "Open", the "for whom" names, and optional marks ("Overdue", "Declined by <name>", "Waiting for <name>", "Cancelled", the event's name); faded when Done; one tap target that opens the task; translated labels passed in, as MoneyRow does.
    - **PhotoGrid**: thumbnails in rows of three, each opening full size in a Dialog; an optional remove button per photo with an accessible name; an optional "Add photo" tile.
    - Mirrored right-to-left, in the gallery in every state (light and dark), passing the axe check.
  - **Tests**: unit "007 AC-4.4 a task row shows title, type, when, assignee and for whom" and the marks have accessible names; PhotoGrid's remove button names its photo; the gallery's size and axe checks over the new entries.
  - **How to test manually**: `/dev/ui?lang=he` and `?lang=en&theme=dark`: the rows and the photo grid look right and mirror correctly.
  - **As built**: a photo opens full size in a `BottomSheet` (Dialog is the confirm-or-cancel component). A done row's title is muted and struck through and its type icon dims; the avatar stays at full strength, because dimmed initials fail the contrast check.

- [x] T004 [P] Add CalendarWeek, CalendarMonth and the calendar layout rule
  - **Blocked by**: none
  - **Covers**: AC-5.1 (component part), AC-5.4 (component part), AC-5.6 (component part)
  - **Files**: src/modules/tasks/rules/calendar-layout.ts (+ calendar-layout.test.ts) — pure, no database, src/ui/components/CalendarWeek.tsx, CalendarMonth.tsx (+ tests), src/ui/index.ts, src/app/dev/ui/sections/CalendarSection.tsx (gallery, with a busy made-up month), messages/*.json, tests/e2e/gallery.spec.ts (also at desktop size for these two), docs/architecture/ui-components.md, docs/architecture/decisions.md only if the approach differs from #77
  - **Acceptance criteria** (research R7):
    - `calendar-layout.ts`: given items (timed, to-do, all-day, multi-day) and a week or month starting on Sunday, returns each day's bars on stable rows (a multi-day bar keeps its row across days and breaks at the week's edge), its to-dos, and its timed items in time order; for the month, at most two items per day and the "+N more" count.
    - **CalendarWeek**: on a phone the seven days as a list; from 1024 px seven columns side by side; today marked.
    - **CalendarMonth**: the grid with day numbers, bars across days, up to two items per day and "+N more", which opens the day's list in a BottomSheet.
    - Items take a member colour or neutral, a faded state, and a link; right-to-left mirrored; axe passes.
  - **Tests**: unit "007 AC-5.1 weeks and months start on Sunday", "007 AC-5.4 a multi-day event is one bar across its days, broken at the week's edge", "007 AC-5.6 a day with more items than fit shows how many more"; the gallery checks at phone and desktop size.
  - **How to test manually**: `/dev/ui?lang=he`: the calendar section's week is a list on a phone and seven columns on a computer; the month shows bars and "+N more", which opens the day.
  - **As built**: the components take plain, already-translated data (`@/ui` can't use the tasks module); the page runs `layoutWeek` / `layoutMonth` (exported from `@/modules/tasks`) and passes the result in. In the month a day is one 44 px button that opens its list, where each thing is a link: the cells are too small for a 44 px target per thing, so an item in the month opens with one tap more (AC-5.5). The desktop-size check is in the gallery test (it widens the phone page to 1440 px), since the desktop projects run only the frame's tests. In the week's columns a bar's title shows on its first day only.

**Checkpoint**: the database, the status rules and the components are ready; nothing visible yet.

---

## Phase 3: User Story 1 — To-dos and the open pool (P1) 🎯 MVP

**Goal**: adults add to-dos, take them from the open pool, mark them done, cancel, delete and restore.

**Independent test**: quickstart Scenario 1.

- [x] T005 [US1] Add to-dos to the tasks module: create, take, done, not done, cancel, delete, restore, the basic lists
  - **Blocked by**: T002
  - **Covers**: AC-1.1 (module part), AC-1.2 (module part), AC-1.3 (module part), AC-1.4 (module part), AC-1.6 (module part), AC-1.7 (module part), AC-1.8 (module part), AC-1.9 (module part), AC-1.10 (module part), AC-1.11 (module part)
  - **Files**: src/modules/tasks/commands/{createTask,updateTask,takeTask,markDone,cancelTask,deleteTask}.ts, src/modules/tasks/queries/{listTasks,getTask,listDeletedTasks}.ts, src/modules/tasks/index.ts, tests/integration/tasks-todos.test.ts
  - **Acceptance criteria**:
    - As in [contracts/tasks-module.md](contracts/tasks-module.md) for these names, to-dos only (appointments in T009, assignment to others in T007, series in T018).
    - `createTask`: title per `data-model.md` `tasks.title`, optional `tasks.due_on`, `tasks.description`, "for whom" (any active members, kids included, through `identity.listActiveMemberIds`), optional assignee: the caller only here (Accepted), else Open; records `created_by`.
    - `takeTask`: Open → Accepted for the caller, in a row lock; if it's no longer Open, `changed` with who has it (research R3).
    - `markDone` (any adult, any status before Done) keeps `status_before_done`; `undoDone` restores it and clears the done fields; `cancelTask` from any status before Done.
    - `updateTask` changes fields; the later save wins for fields (research R3).
    - `deleteTask` / `restoreTask`: soft delete; restore brings the task back unchanged.
    - `listTasks` for `mine` (assigned to the caller and Accepted), `open`, `done` (Done and Cancelled, newest first); "Overdue" worked out from `todayIn` (research R4); `getTask` with the actions its status allows the caller.
  - **Tests**: integration "007 AC-1.1 a to-do keeps its title, due date, for whom and description, and who created it", "007 AC-1.2 a task with no assignee is Open and in the open pool", "007 AC-1.3 I'll take it makes the caller the assignee, Accepted" and "007 AC-1.3 the first take wins" (two transactions in parallel: one wins, the other gets `changed`), "007 AC-1.4 choosing yourself is Accepted", "007 AC-1.6 any adult marks any task done, with who and when", "007 AC-1.7 not done after all goes back to the status before", "007 AC-1.8 a cancelled task leaves the open pool and my tasks and is listed in done", "007 AC-1.9 an edit changes the task's fields", "007 AC-1.10 a deleted task leaves every list and is restored unchanged", "007 AC-1.11 a to-do due before today is overdue".
  - **How to test manually**: `npm run test:integration -- tasks-todos`: passes.

- [x] T006 [US1] Build Tasks, the task form and the task page, with "Task" in "+" and the menu
  - **Blocked by**: T003, T005
  - **Covers**: AC-1.1, AC-1.2, AC-1.3, AC-1.4, AC-1.5, AC-1.6, AC-1.7, AC-1.8, AC-1.9, AC-1.10, AC-1.11, AC-4.5, AC-10.4 (screens part)
  - **Files**: src/app/(app)/(shell)/tasks/{page.tsx,TasksScreen.tsx,tasks-server.ts (`tasksPage()`, `tasksAction()`),actions.ts,TaskForm.tsx,new/page.tsx,[id]/page.tsx,[id]/edit/page.tsx,deleted/page.tsx}, src/app/(app)/(shell)/navigation.ts (Tasks after Today and before Money; the "Task" quick-add kind) and navigation.test.ts, messages/he.json, messages/en.json, tests/e2e/tasks-todos.spec.ts, tests/e2e/shell/ (the new menu entry), docs/product/ui-ux.md only if the menu order needs a change-log line
  - **Acceptance criteria**:
    - As in [contracts/routes.md](contracts/routes.md) for `/tasks` (tabs "My tasks", "Open pool", "Done"; "All tasks" and "Calendar" come in T010 and T013), `/tasks/new`, `/tasks/[id]`, `/tasks/[id]/edit`, `/tasks/deleted`.
    - The form opens with the title focused and type, date and assignee on the first screen (assignee: "Nobody" or "Me" until T008); for whom and description below (AC-1.5, research R11).
    - The task page shows the buttons `allowedActions` gives; delete shows a toast with "Undo" (useUndoToast, spec 006).
    - Every page `requireReleased("tasks")`; the menu entry and the quick-add kind check `isReleased("tasks")`.
  - **Tests**: e2e (phone, he and en) "007 AC-1.1 an adult adds a to-do with all its fields", "007 AC-1.2 a to-do with no assignee appears in the open pool for the other adult", "007 AC-1.3 the other adult takes it and sees it in my tasks", "007 AC-1.4 choosing me saves it accepted", "007 AC-1.5 '+' Task opens the form with the title focused and saves in one screen", "007 AC-1.6 the task is marked done and moves to done", "007 AC-1.7 not done after all puts it back", "007 AC-1.8 a cancelled task shows in done as cancelled", "007 AC-1.9 an edit shows in the list", "007 AC-1.10 delete, undo, delete again and restore from deleted", "007 AC-1.11 an overdue to-do is marked", "007 AC-4.5 Tasks comes after Today and before Money in the menu", "007 AC-10.4 with tasks off there's no Tasks entry and no Task in '+'" (navigation unit test).
  - **How to test manually** (preview link, House A's two adults):
    - As adult 1: "+" → Task, type "Fix the sink", Thursday, save with nobody. Under 10 seconds.
    - As adult 2: Tasks → Open pool → "I'll take it": it's in My tasks.
    - As adult 1: mark it done, then "Not done after all". Cancel another task: it's in Done marked "Cancelled".
    - Delete a task, tap Undo; delete it again and restore it from "Deleted".
    - A to-do due yesterday shows "Overdue". The menu shows Tasks between Today and Money. Repeat in English.
  - **As built**: "I'll take it" sits on each open-pool row as well as on the task page, so taking needs no extra tap. Shared pieces beside the listed files: `TasksScreen.tsx` (the frame), `task-rows.ts` (rows for TaskRow), `form-data.ts`, `TaskButtons.tsx`, `TakeButton.tsx`, `TaskError.tsx`, `useTaskUndoToast.ts` and `deleted/RestoreTaskButton.tsx`. The description needed a several-line field, so `TextArea` was added to `@/ui` (with its gallery sample). The type choice comes with appointments (T009). The e2e names combine criteria that are one flow (for example AC-1.2 with AC-1.3).

---

## Phase 4: User Story 2 — Asking someone, and answering (P1)

**Goal**: assign a task to another adult, who accepts or declines in the app.

**Independent test**: quickstart Scenario 2.

- [x] T007 [US2] Add assigning, answering and reassigning to the tasks module
  - **Blocked by**: T005
  - **Covers**: AC-2.1 (module part), AC-2.3 (module part), AC-2.4 (module part), AC-2.5 (module part), AC-2.6 (module part), AC-2.7 (module part), AC-2.8
  - **Files**: src/modules/tasks/commands/{createTask,updateTask,answerTask}.ts, src/modules/tasks/queries/{listWaitingForMe,countWaitingForMe,getTask,listTasks}.ts, src/modules/tasks/index.ts, tests/integration/tasks-answers.test.ts, tests/integration/tasks-race.test.ts
  - **Acceptance criteria**:
    - Assigning another active adult (checked as an adult of the house) makes the task Waiting with `assigned_by`; assigning yourself makes it Accepted; removing the assignee makes it Open (data-model.md "Status changes").
    - `answerTask`: only the assignee (`not-assignee` otherwise); accept → Accepted; decline with an optional reason per `data-model.md` `tasks.decline_reason` → Open with no assignee, `declined_by` and the reason set; taking or assigning clears them.
    - Status actions take the status the person saw and refuse with `changed` (with the current status and member) when it differs (research R3).
    - `listWaitingForMe` and `countWaitingForMe` for the caller; `getTask` shows "Waiting for <name>" without Accept or Decline to anyone but the assignee, and "Declined by <name>" with the reason; `listTasks("open")` rows carry the decline.
    - Nothing in this spec shows a person their own action as news (AC-2.8): no unread marks or counters except the waiting count, which counts only tasks someone else assigned.
  - **Tests**: integration "007 AC-2.1 assigning another adult makes it waiting, with who asked", "007 AC-2.3 accepting makes it accepted and in my tasks", "007 AC-2.4 declining puts it back in the open pool, with the reason", "007 AC-2.5 the decline shows on the task and its open-pool row until someone takes or assigns it", "007 AC-2.6 reassigning: another adult waits, myself is accepted, nobody is open", "007 AC-2.7 only the assignee may accept or decline", "007 AC-2.8 assigning yourself never counts as waiting for your answer"; tasks-race.test.ts: accepting a task reassigned a moment earlier is refused with `changed`; two answers at once: one wins.
  - **How to test manually**: `npm run test:integration -- tasks-answers tasks-race`: pass.
  - **As built**: a person answering a task that has since gone to someone else is told `not-assignee`; when its status moved (taken back, done), `changed`. The race test reassigns the task to the asker (Accepted), so the partner's accept is `changed`.

- [x] T008 [US2] Build "Waiting for my answer", Accept and Decline, and the menu's waiting count
  - **Blocked by**: T006, T007
  - **Covers**: AC-2.1, AC-2.2, AC-2.3, AC-2.4, AC-2.5, AC-2.6, AC-2.7
  - **Files**: src/app/(app)/(shell)/tasks/{page.tsx,actions.ts,TaskForm.tsx (any adult as assignee),[id]/page.tsx,DeclineSheet.tsx}, src/app/(app)/(shell)/layout.tsx and navigation.ts (the count on Tasks, only when `tasks` is released), src/ui/components/NavList.tsx and SideNav.tsx only if a count badge is missing (with a gallery entry), messages/*.json, tests/e2e/tasks-answers.spec.ts
  - **Acceptance criteria**:
    - "My tasks" starts with "Waiting for my answer", each row with Accept and Decline; Decline opens a sheet with an optional reason.
    - The menu's Tasks shows how many are waiting for the person (hidden at 0).
    - A refused action (`changed`) shows what happened ("Dana just took this task") and refreshes the page.
  - **Tests**: e2e (two browser contexts) "007 AC-2.1 a task assigned to the other adult shows waiting for them", "007 AC-2.2 the other adult sees it first under waiting for my answer, and the menu count", "007 AC-2.3 accept moves it to my tasks", "007 AC-2.4 decline with a reason puts it in the open pool", "007 AC-2.5 the asker sees declined by and the reason on the task and the open-pool row", "007 AC-2.6 reassigning an accepted task makes it waiting for the new adult", "007 AC-2.7 the asker sees waiting for, without accept or decline".
  - **How to test manually** (two phones):
    - Adult 1 assigns "Take Noam to the dentist" to adult 2: it shows "Waiting for <adult 2>", with no Accept or Decline.
    - Adult 2: the menu's Tasks shows 1; Tasks starts with "Waiting for my answer". Accept.
    - Adult 1 assigns another; adult 2 declines with "I'm abroad that week". The task and its open-pool row show "Declined by <adult 2>" and the reason.
    - Reassign an accepted task to adult 1: it's waiting for adult 1.
    - Both phones on one open task, "I'll take it" on both: one wins, the other is told.
  - **As built**: NavList had no count, so items gained `count` (with a gallery sample). Accept and Decline are `AnswerButtons.tsx`, used on the rows and the task page. The person is told who changed a task from the names the page already has (`TaskError.tsx`). The e2e test names combine the criteria of one flow.

---

## Phase 5: User Story 3 — Appointments (P1)

**Goal**: appointments with a date, times and a place, in the house's time zone.

**Independent test**: quickstart Scenario 3.

- [x] T009 [US3] Add appointments: times in the house's zone, location, and changing the type
  - **Blocked by**: T008
  - **Covers**: AC-3.1, AC-3.2, AC-3.3
  - **Files**: src/modules/tasks/commands/{createTask,updateTask}.ts, src/modules/tasks/times.ts (+ times.test.ts: local date and time ↔ UTC in the house's zone, same-day check), src/modules/tasks/schemas.ts, src/app/(app)/(shell)/tasks/{TaskForm.tsx,[id]/page.tsx}, messages/*.json, tests/integration/tasks-appointments.test.ts, tests/e2e/tasks-appointments.spec.ts
  - **Acceptance criteria**:
    - An appointment needs a date and a start time; the end time is optional, after the start, on the same day in the house's zone; `data-model.md` `tasks.starts_at`, `tasks.ends_at`, `tasks.location` (`bad-times` otherwise; research R4).
    - Shown everywhere as day/month/year and 24-hour time in the house's zone.
    - Changing the type: a due date becomes the appointment's date (a start time is then needed); time and location are dropped when it becomes a to-do, only after the person confirms (`type-change-needs-confirm` without it).
  - **Tests**: unit times.test.ts around the summer-time changes in Asia/Jerusalem; integration "007 AC-3.1 an appointment needs a start, and its end is after it on the same day", "007 AC-3.3 changing the type moves the date and drops time and place only when confirmed"; e2e "007 AC-3.2 an appointment shows its date and 24-hour time in the house's zone", "007 AC-3.3 changing an appointment to a to-do asks first".
  - **How to test manually**:
    - Add an appointment Tuesday 16:00–16:30 at "Herzl 1 clinic", for a kid: it shows the date as day/month/year and 24-hour times.
    - Try an end time before the start: refused.
    - Change it to a to-do: Homi asks before dropping the time and place.
  - **As built**: the type is a choice at the top of the form (To-do / Appointment); both sets of fields stay on the page, only hidden, so switching back and forth keeps what was typed. Beside the listed files: `commands/appointment-times.ts` (date and clock times → UTC, `bad-times`), `tasks/task-when.ts` (the "12/01/2027 · 16:00–16:30" text every screen shows), and Input's `time` type in `@/ui`. A time that doesn't exist on the house's clocks (the hour skipped when summer time starts) moves forward; one that happens twice takes the first. When the server refuses the times, the form keeps everything typed (`src/lib/send-form.ts`).

---

## Phase 6: User Story 4 — Task lists and history (P2)

**Goal**: "All tasks" with filters, the order of every list, filters on "Done".

**Independent test**: quickstart Scenario 4.

- [x] T010 [US4] Add "All tasks", the filters and the list order
  - **Blocked by**: T009
  - **Covers**: AC-4.1, AC-4.2, AC-4.3, AC-4.4
  - **Files**: src/modules/tasks/queries/listTasks.ts, src/modules/tasks/schemas.ts (filters), src/app/(app)/(shell)/tasks/{page.tsx,TaskFilters.tsx}, messages/*.json, tests/integration/tasks-lists.test.ts, tests/e2e/tasks-lists.spec.ts
  - **Acceptance criteria**:
    - `listTasks("all")`: every task not Done or Cancelled. Filters by assignee, for whom, status and type, combinable, on "All tasks" and "Done"; in the address (`?assignee=&for=&status=&type=`); "Clear" removes them all (research R6).
    - Order: due soonest first (appointment start, or the to-do's due date at the start of that day in the house's zone), undated to-dos last, newest first among them; "Done" newest first by when it was done or cancelled, 50 a page.
    - Each row uses TaskRow with all its fields (AC-4.4).
  - **Tests**: integration "007 AC-4.1 each tab holds exactly its statuses" (over every status), "007 AC-4.2 tasks are ordered by when they're due, undated last", "007 AC-4.3 filters combine and clear"; e2e "007 AC-4.3 filtering all tasks by for whom and type, then clearing", "007 AC-4.4 a row shows title, type, when, assignee and for whom".
  - **How to test manually**: open My tasks, Open pool, All tasks and Done, and check each against the statuses. In All tasks, filter by a kid, then also by type; tap "Clear". Use Back: the filters come back with the page.
  - **As built**: `listTasks(tx, view, filters)`; the filters are four choices that change the list as soon as one is picked (as shopping's history does, with a hint saying so) and "Clear filters" shows only while one is set. A value in the address that isn't a filter is dropped, not refused. "Done" shows 50, then "Older tasks" (`?before=<last task>`), keeping the filters. The status choice offers only the statuses of the tab it is on.

---

## Phase 7: User Story 6 — Events (P2)

**Goal**: events with participants and guests, and tasks linked to them.

**Independent test**: quickstart Scenario 6.

- [x] T011 [US6] Add events to the tasks module: events, participants, guests, linked tasks
  - **Blocked by**: T009
  - **Covers**: AC-6.1 (module part), AC-6.2 (module part), AC-6.3 (module part), AC-6.4 (module part), AC-6.5 (module part), AC-6.6 (module part), AC-6.7 (module part)
  - **Files**: src/modules/tasks/commands/{createEvent,updateEvent,deleteEvent}.ts, src/modules/tasks/commands/{createTask,updateTask}.ts (`eventId`), src/modules/tasks/queries/{listEvents,getEvent,listDeletedEvents,listTasks,getTask}.ts, src/modules/tasks/index.ts, src/modules/tasks/schemas.ts, tests/integration/events.test.ts
  - **Acceptance criteria**:
    - Events with `data-model.md` `events.title`, `events.kind` (slot, all day, days) and its columns, `events.location`, `events.note`; times through times.ts (T009).
    - Participants: any members of the house, kids included, and guests per `data-model.md` `event_participants.guest_name`; editing replaces the list (old rows soft-deleted).
    - A task can be created with or linked to an event, or unlinked, without changing anything else on the task; `listTasks` and `getTask` carry the event's name only while the event isn't deleted.
    - `listEvents`: upcoming (ending today or later in the house's zone) soonest first, or past newest first. `getEvent`: participants, guests, linked tasks with status and assignee. No owner and no status on an event.
    - Delete and restore events; their linked tasks stay.
  - **Tests**: integration "007 AC-6.1 an event can be a time slot, all day or a range of days, with its fields", "007 AC-6.2 participants are members, kids included, and guest names", "007 AC-6.3 a task added from an event is an ordinary task linked to it", "007 AC-6.4 linking and unlinking a task changes nothing else on it", "007 AC-6.5 upcoming events soonest first, past newest first", "007 AC-6.6 a deleted event's tasks stay without its name and get it back on restore", "007 AC-6.7 an event has no owner and no status".
  - **How to test manually**: `npm run test:integration -- events`: passes.
  - **As built**: an event is saved whole (`eventInputSchema`, one shape per kind), so editing replaces every field and the participants. Linking and unlinking is `updateTask(tx, id, { eventId })`. Shared pieces: `commands/event-store.ts` (the lock, the columns per kind, the participants) and `queries/event-rows.ts`. Participants are listed members first, then guests, each by name. The past list shows the latest 100 events (no paging yet).

- [x] T012 [US6] Build Events, the event form and the event page, with "Event" in "+" and the menu
  - **Blocked by**: T010, T011
  - **Covers**: AC-6.1, AC-6.2, AC-6.3, AC-6.4, AC-6.5, AC-6.6, AC-6.7
  - **Files**: src/app/(app)/(shell)/events/{page.tsx,EventsScreen.tsx,actions.ts,EventForm.tsx,ParticipantsPicker.tsx,new/page.tsx,[id]/page.tsx,[id]/edit/page.tsx,deleted/page.tsx,LinkTaskSheet.tsx}, src/app/(app)/(shell)/tasks/{TaskForm.tsx (`?event=`),[id]/page.tsx (the event's name and link)}, src/app/(app)/(shell)/navigation.ts (Events with the house's items; the "Event" quick-add kind) and its test, messages/*.json, tests/e2e/events.spec.ts
  - **Acceptance criteria**:
    - As in [contracts/routes.md](contracts/routes.md) for `/events`, `/events/new`, `/events/[id]`, `/events/[id]/edit`, `/events/deleted`.
    - The form switches its date fields with the kind; participants pick members (with photos and colours) and add guests by name.
    - The event page lists its tasks, "+ Task" (`/tasks/new?event=`) and "Link a task"; a task shows its event's name and links to it.
    - Everything behind `tasks`, like the task pages.
  - **Tests**: e2e "007 AC-6.1 adding a multi-day, a timed and an all-day event", "007 AC-6.2 members and a guest as participants", "007 AC-6.3 a task added inside the event shows there and in tasks with its name", "007 AC-6.4 linking and unlinking an existing task", "007 AC-6.5 the events list and past events, and Events in the menu", "007 AC-6.6 delete and restore an event, its tasks stay", "007 AC-6.7 the event page shows no owner or status".
  - **How to test manually**:
    - "+" → Event: "Hotel vacation", days 3–7 of next month, all members and a guest "Grandma".
    - Add a timed event and an all-day event.
    - Inside the vacation add "Book the hotel" (you) and "Pack the car" (open): both are in Tasks with the event's name. Link an existing task, then unlink it.
    - Events: upcoming soonest first; Past. Delete the vacation: its tasks stay without the name; restore it.
  - **As built**: events are part of the `tasks` switch, so their pages and actions use `tasksPage()` and `tasksAction()` from `tasks/tasks-server.ts`, and the release-gate test checks both folders. Beside the listed files: `event-shown.ts` (when an event is, and participants' names), `form-data.ts`, `EventButtons.tsx`, `UnlinkTaskButton.tsx` and `deleted/RestoreEventButton.tsx`. A list row for events was needed, so `EventRow` was added to `@/ui` (with its gallery sample), and Input gained `onKeyDown` so Enter adds a guest. A new event opens on its own page, where its tasks are added. "Link a task" offers the house's tasks not done or cancelled that aren't in this event yet. When the server refuses the event, the form keeps everything typed, participants and guests too (`src/lib/send-form.ts`).

---

## Phase 8: User Story 5 — The calendar (P2)

**Goal**: week and month views with tasks and events in members' colours.

**Independent test**: quickstart Scenario 5.

- [x] T013 [US5] Build the calendar at /tasks/calendar
  - **Blocked by**: T004, T012
  - **Covers**: AC-5.1, AC-5.2, AC-5.3, AC-5.4, AC-5.5, AC-5.6
  - **Files**: src/modules/tasks/queries/getCalendar.ts, src/modules/tasks/schemas.ts (the range: real days, in order, at most 42), src/modules/tasks/index.ts, src/app/(app)/(shell)/tasks/calendar/page.tsx, src/app/(app)/(shell)/tasks/TasksScreen.tsx (the Calendar tab), src/ui/components/PeriodSwitcher.tsx (previous / the week or month / next; `MonthSwitcher` now uses it) with its gallery section, messages/*.json, tests/integration/tasks-calendar.test.ts, tests/e2e/calendar.spec.ts (phone profiles; the seven columns are checked by widening the page to 1440 px inside the test, as the desktop projects run only the frame's tests)
  - **Acceptance criteria**:
    - `getCalendar(from, to)`: tasks not Cancelled and events in the range in the house's zone, each with its assignee's colour or neutral with "Open", Done marked to be faded (research R7). (Later repeating dates come in T020.)
    - `/tasks/calendar?view=week|month&date=`: week by default; previous, next, "Today"; the week starts on Sunday; every item links to its task or event; "+N more" opens the day.
  - **Tests**: integration "007 AC-5.2 appointments carry their assignee's colour, open ones neutral, done ones faded", "007 AC-5.3 to-dos with a due date are on their day, cancelled ones are not"; e2e "007 AC-5.1 switching week and month, previous, next and today", "007 AC-5.4 a multi-day event is a bar across its days", "007 AC-5.5 tapping an item opens it", "007 AC-5.6 a busy day shows how many more and lists them".
  - **How to test manually**:
    - Calendar → week: appointments at their time in their assignee's colour, an open one neutral with "Open", to-dos on their day, a done one faded. The week starts on Sunday.
    - Next, previous, "Today"; the month view; a busy day's "+N more".
    - Tap an appointment and an event: each opens. On a computer the week is seven columns.

---

## Phase 9: User Story 8 — "Did this cost anything?" (P2)

**Goal**: marking a task done can lead into money's expense form, linked both ways.

**Independent test**: quickstart Scenario 8.

- [x] T014 [US8] Ask "Did this cost anything?", prefill money's form, and link the expense and the task
  - **Blocked by**: T013
  - **Covers**: AC-8.1, AC-8.2, AC-8.3, AC-8.4, AC-8.5
  - **Files**: src/modules/finance/commands/createExpense.ts (an optional third argument `{ source: "task", sourceId }`, research R9) and finance's tests, src/modules/tasks/queries/getTaskForExpense.ts, src/modules/tasks/index.ts, src/app/(app)/(shell)/tasks/[id]/{page.tsx,CostDialog.tsx}, src/app/(app)/(shell)/money/expenses/{new/page.tsx (`?task=`),actions.ts (re-checks the task, passes the source),ExpenseForm.tsx (hidden task id),[id]/page.tsx ("came from: task" link)}, messages/*.json, tests/integration/finance-tasks.test.ts, tests/e2e/tasks-cost.spec.ts, tests/e2e/tasks-todos.spec.ts (answers "No" after "Mark done") and two helpers in tests/e2e/fixtures.ts (`hideCategory`, `taskExpensesOf`), src/app/(app)/(shell)/tasks/{TaskButtons.tsx (opens the dialog after "Mark done"),release-gate.test.ts (AC-8.5)}, docs/architecture/architecture.md (change log)
  - **Acceptance criteria**:
    - After "Mark done" succeeds, a dialog asks "Did this cost anything?" only when `finance` is released; "No" closes it.
    - "Yes" opens `/money/expenses/new?task=<id>&back=/tasks/<id>` prefilled: the title as description; Home maintenance (`finance.findDefaultCategory("home_maintenance")`), or the house's first visible category; the assignee as payer, or the person who marked it done; today in the house's zone. An unknown or other house's task id is ignored.
    - Saving creates the expense with source `task` and the task's id, only through the server-side argument (never a form field); leaving creates nothing.
    - The task page lists its expenses from `finance.listExpensesBySource("task", [id])` with their current amount, and "deleted in money" where it applies; the expense page says "came from: task" with a link while `tasks` is released.
  - **Tests**: integration "007 AC-8.3 an expense saved from a task has source task and its id", "007 AC-8.4 the task shows its expense's current amount, and deleted in money", the source can't be set from the form's fields, another house's task id is ignored; e2e "007 AC-8.1 marking done asks, and no creates nothing", "007 AC-8.2 yes opens money's form prefilled", "007 AC-8.3 the saved expense links to the task and back"; "007 AC-8.5 with finance off, marking done doesn't ask and the task shows no expenses" in the tasks release-gate test. *(Built as a release-gate check instead of a production-mode browser test: in production mode the `tasks` switch is off too, so the task page itself is "not found", and turning it on during the run would race with the other production tests, which share the switches; the same reason as shopping's AC-8.4.)* With a task from "Yes", money's "More details" starts open, so the prefilled description and payer can be seen; an assignee who can't be a payer (for example someone who left) falls back to the person marking it done.
  - **How to test manually**:
    - Mark a task done: "Did this cost anything?". Yes: money's form has the title, Home maintenance, the assignee and today. Enter ₪45 and save.
    - The expense says "came from: task" and links back; the task shows ₪45. Delete the expense in money: the task shows it as deleted.
    - Mark another done, tap No: nothing is created. Open the form and leave: nothing is created.

---

## Phase 10: User Story 7 — Comments and photos (P3)

**Goal**: comments on tasks, photos on tasks and events.

**Independent test**: quickstart Scenario 7.

- [x] T015 [US7] Add comments on tasks
  - **Blocked by**: T014
  - **Covers**: AC-7.1, AC-7.2, AC-7.5 (comments part)
  - **Files**: src/modules/tasks/commands/comments.ts, src/modules/tasks/queries/getTask.ts, src/modules/tasks/index.ts, src/app/(app)/(shell)/tasks/actions.ts (the three comment actions), src/app/(app)/(shell)/tasks/[id]/{page.tsx,Comments.tsx}, messages/*.json, tests/integration/tasks-comments.test.ts, tests/e2e/tasks-comments.spec.ts. Deleting a comment asks first, since it has no "Undo" (research R8).
  - **Acceptance criteria**:
    - `addComment`, `updateComment`, `deleteComment` with `data-model.md` `comments.body`; only the author edits or deletes (`not-author`, and the database policy of T001); an edit sets `comments.edited_at`.
    - The task page lists comments oldest first with the author's name, photo and when (former members labelled as such, via `identity.getMemberLabels`), "edited" where it applies.
  - **Tests**: integration "007 AC-7.1 comments come oldest first with their author", "007 AC-7.2 only the author edits or deletes a comment, and an edit is marked", "007 AC-7.5 another house can't read or write a task's comments"; e2e "007 AC-7.1 two adults comment on a task", "007 AC-7.2 editing your own comment shows edited, and the other's can't be edited".
  - **How to test manually**: comment on a task; as the other adult, see it and reply. Edit your comment ("edited" shows), delete it. You can't edit the other adult's comment.

- [x] T016 [US7] Add photos on tasks and events in supabase/migrations/0018_tasks_photos.sql
  - **Blocked by**: T015
  - **Covers**: AC-7.3, AC-7.4, AC-7.5
  - **Files**: supabase/migrations/0018_tasks_photos.sql, supabase/tests/tasks.test.sql, src/lib/db/types.ts, src/lib/photos/paths.ts (two new path shapes, `MAX_PHOTO_SIDE.attachment = 1600`) and its test, src/app/photos/[...path]/route.test.ts, src/modules/tasks/commands/photos.ts, src/modules/tasks/queries/{getTask,getEvent,photo-rows}.ts, src/modules/tasks/errors.ts (the trigger's `photos_at_most_ten` is `too-many-photos`), src/modules/tasks/index.ts, src/app/(app)/(shell)/tasks/{Photos.tsx,photo-actions.ts} (PhotoGrid with add and remove, shared by both pages), src/app/(app)/(shell)/tasks/[id]/page.tsx and events/[id]/page.tsx, tests/integration/fixtures.ts (the two tables in `TASKS_TABLES`), messages/*.json, tests/integration/tasks-photos.test.ts, tests/integration/isolation.test.ts, tests/e2e/tasks-photos.spec.ts, docs/architecture/architecture.md ("Files", change log)
  - **Acceptance criteria**:
    - Tables `task_photos` and `event_photos` as in `data-model.md` `task_photos.path`, `task_photos.size`, through `enable_household_table`, with the trigger refusing an 11th undeleted photo.
    - `tasks.photo_house`, `tasks.may_read_photo`, `tasks.may_upload_photo` and the policies `photos_tasks_read` and `photos_tasks_upload` (data-model.md "Storage"; research R8); no update or delete policy.
    - `addPhoto` shrinks on the phone to 1600 px under 300 KB (the existing `shrinkPhoto`), stores with the person's session, then writes the row; at most 10 (`too-many-photos`); `removePhoto` soft-deletes with "Undo"; the file stays.
  - **Tests**: pgTAP: the 11th photo is refused; path functions accept only the new shapes. Integration "007 AC-7.3 up to 10 photos on a task or an event", "007 AC-7.4 removing a photo hides it and undo brings it back", "007 AC-7.5 House B and a signed-out client can't read or upload House A's task and event photos" (storage and the `/photos` route); e2e "007 AC-7.3 adding a photo shows its thumbnail and opens it full size", "007 AC-7.4 remove and undo".
  - **How to test manually**: add two photos to a task and one to an event (choosing files on a laptop); open one full size. Remove one, tap Undo. As House B, open a House A photo's address: refused. Taking a photo with the camera and choosing one from a phone's camera roll is in docs/pre-production-checks.md.

---

## Phase 11: User Story 9 — Repeating tasks and rotation (P3)

**Goal**: repeating tasks with occurrences of their own, rotation, "just this one" and "from now on".

**Independent test**: quickstart Scenario 9.

- [x] T017 [P] [US9] Work out repeating dates and rotation in src/modules/tasks/rules/occurrences.ts
  - **Blocked by**: T002
  - **Covers**: AC-9.1 (rule part), AC-9.4 (rule part)
  - **Files**: src/modules/tasks/rules/occurrences.ts (+ occurrences.test.ts) — pure, no database, src/modules/tasks/index.ts. The repeat rule's schema (`repeatRuleSchema` in schemas.ts) was already built in T002, so schemas.ts is unchanged.
  - **Acceptance criteria** (research R5):
    - `occurrenceDates(rule, from, to)` (no time zone: plain house days; each date comes with its number in the series, for rotation and "after N times") for daily, weekly on chosen days, monthly on a date or the nth weekday, yearly, every N, ending never, on a date or after a count, matching `data-model.md` `series.frequency`, `series.interval`, `series.weekdays`, `series.month_day`, `series.month_week`, `series.month_weekday`, `series.ends_on`, `series.end_count`. A month without the day has no date.
    - `rotationAssignee(n, rotation)`: position n mod k.
  - **Tests**: unit "007 AC-9.1 every kind of rule gives exactly its dates" (a table, including the 31st, the fifth Tuesday, 29 February, every 2 weeks, after 5 times, until a date, and weeks around the summer-time changes), "007 AC-9.4 rotation goes to each adult in turn".
  - **How to test manually**: `npm run test:unit -- occurrences`: passes. Read the table of cases in the test: each is a rule you'd recognise.

- [x] T018 [US9] Add series, acceptances, rotation and the daily occurrences job
  - **Blocked by**: T016, T017
  - **Covers**: AC-9.2 (module part), AC-9.3, AC-9.4, AC-9.5
  - **Files**: src/modules/tasks/commands/{createTask,answerTask,createUpcomingOccurrences,assignment,task-store}.ts, src/modules/tasks/schemas.ts (`repeat` and `rotation` on a new task), src/modules/tasks/series.ts (making occurrences from a series), src/modules/tasks/index.ts, src/lib/jobs/tasksOccurrences.ts and registry.ts, supabase/migrations/0019_tasks_occurrences_job.sql, tests/integration/tasks-series.test.ts (the job's tests too, next to the series they make, as finance-income.test.ts does), docs/architecture/architecture.md (jobs table, change log)
  - **Acceptance criteria**:
    - `createTask` with a repeat rule writes the series (template, rotation rows in order, assignee) and, in the same transaction, its occurrences up to 60 days ahead, each a task with `occurs_on` and `occurrence_number`. The first occurrence is always made, even beyond 60 days; a rule with no date from today on is `invalid`. Choosing yourself (alone or in the rotation) records your acceptance, as choosing yourself for one task makes it Accepted (AC-2.1).
    - The occurrence's assignee: the series' assignee, or `rotationAssignee` among the rotation's undeleted members; Accepted if that member has a `series_acceptances` row, Waiting if not, Open with no one.
    - Accepting one occurrence adds the acceptance and makes all that member's Waiting occurrences of the series Accepted.
    - Reassigning, marking done or cancelling one occurrence changes only it; the rotation order is unchanged.
    - `createUpcomingOccurrences` for every house (`identity.listHousesForJobs`), idempotent through the unique `(series_id, occurs_on)`; `tasks-occurrences` daily at 02:15 UTC.
  - **Tests**: integration "007 AC-9.2 a series makes each occurrence a task of its own, 60 days ahead", "007 AC-9.3 accepting one occurrence accepts all of them for that adult", "007 AC-9.4 rotation assigns in order, waiting until each adult accepts once", "007 AC-9.5 changing one occurrence leaves the others and the order", and for the job "007 AC-9.2 running the job twice adds nothing, and a day later adds the next date", its schedule, and nothing in production while `tasks` is off.
  - **How to test manually**: `npm run test:integration -- tasks-series jobs`: pass. With `npm run dev` running, `npm run job -- tasks-occurrences` locally twice: the second run adds nothing.

- [x] T019 [US9] Add "just this one" and "from now on" for editing and deleting occurrences
  - **Blocked by**: T018
  - **Covers**: AC-9.6 (module part), AC-9.7 (module part)
  - **Files**: supabase/migrations/0020_tasks_series_split_from.sql and src/lib/db/types.ts (added after the independent review: a series records the one it was split off, so a later "from now on" reaches it), src/modules/tasks/commands/{updateTask,deleteTask,series-changes}.ts, src/modules/tasks/series.ts (`splitSeries`), src/modules/tasks/schemas.ts (the scope; a rule and rotation for "from now on"), src/modules/tasks/queries/listDeletedTasks.ts, src/app/(app)/(shell)/events/actions.ts (linking an occurrence to an event is "just this one"), tests/integration/tasks-series-changes.test.ts
  - **Acceptance criteria** (research R5):
    - For an occurrence, `updateTask` and `deleteTask` need a scope (`series-scope-needed` without it).
    - "Just this one": only that row, marked `detached`.
    - "From now on": the old series ends the day before; a new series starts from that occurrence with the new rule and template and copies the acceptances (its rotation starts with whoever's turn it was, and "after N times" counts what's left, so the turns and the count carry on). Every later occurrence moves to the new series as it is, so it never makes a second one on their dates; those not Done or Cancelled and not detached are updated in place when the dates didn't change, or soft-deleted and remade when they did (replaced ones aren't listed in "Deleted"); detached ones and past ones never change. The dates come from the rule then, not the due date or date fields.
    - Deleting "from now on" splits the series the same way and soft-deletes the new series with its occurrences not Done or Cancelled, with one `deleted_at`; "Deleted" shows them as one item; restoring brings back the same rows and the series goes on. An occurrence deleted "just this one" is marked detached, so the daily job doesn't make its date again.
  - **Tests**: integration "007 AC-9.6 just this one changes one occurrence; from now on changes it and later ones not edited alone, never past ones" (also with changed days), "007 AC-9.7 deleting from now on is one item in deleted and restores the same occurrences".
  - **How to test manually**: `npm run test:integration -- tasks-series-changes`: passes.

- [x] T020 [US9] Build repeating tasks on the screens: the repeat fields, the scope question, later dates on the calendar
  - **Blocked by**: T019
  - **Covers**: AC-9.1, AC-9.2, AC-9.6, AC-9.7
  - **Files**: src/app/(app)/(shell)/tasks/{TaskForm.tsx,RepeatFields.tsx,ScopeDialog.tsx,repeat-form.ts (the form's choice ↔ the rule; the first date is the task's own date),repeat-words.ts and repeat-words.test.ts (the rule in words),TaskButtons.tsx (the scope question on delete),actions.ts,[id]/page.tsx (the rule),[id]/edit/page.tsx (the series' rule and turns),deleted/page.tsx ("Repeating task, N dates")}, src/modules/tasks/queries/{getCalendar.ts (later dates beyond 60 days, faded, linking to the series' next real occurrence),getTask.ts (`repeat`: rule, turns, detached)}, src/ui/{icons.tsx (`Repeat`),components/calendar-entry.tsx (`repeatingLabel`: dashed and faded),components/CalendarWeek.test.tsx}, src/app/dev/ui/sections/CalendarSection.tsx, messages/*.json, tests/e2e/tasks-series.spec.ts and tests/e2e/fixtures.ts (`occurrencesOf`), tests/integration/tasks-calendar.test.ts. The Repeat section shows when adding a task and when editing an occurrence; turning a one-off task into a repeating one while editing isn't offered yet (the module refuses it as `invalid`).
  - **Acceptance criteria**:
    - The form's "Repeat" section: daily, weekly (days), monthly (a date or "the second Tuesday"), yearly; every N; ending never, on a date or after N times; rotation: pick adults and order them.
    - Saving or deleting an occurrence asks "Just this one" or "From now on".
    - The task page shows the rule in words ("Every Sunday and Wednesday, rotating between Dana and Avi").
    - The calendar shows later dates beyond the created ones, faded and marked as repeating (plan, flagged point 1).
  - **Tests**: e2e "007 AC-9.1 creating a weekly task rotating between two adults", "007 AC-9.6 editing just this one and from now on", "007 AC-9.7 deleting from now on and restoring it"; integration "007 AC-9.2 the calendar shows repeating dates beyond 60 days, faded".
  - **How to test manually**:
    - Add "Take out the trash", weekly on Sunday and Wednesday, rotating between the two adults. Each adult accepts one turn: all their turns are Accepted.
    - Reassign one occurrence: only it changes. Edit one "Just this one", another "From now on" (new title): later ones change, earlier ones and the one changed alone don't.
    - Month view three months ahead: the dates still show, faded. Delete "From now on", restore it from "Deleted".

---

## Phase 12: User Story 10 — Only the house's adults (P1, sweep)

**Goal**: prove access, audit, removal and the switch across everything, and seed House A.

**Independent test**: quickstart Scenario 10.

- [x] T021 [US10] Check access, audit, removal and the switch across all of tasks, and seed House A's tasks and events
  - **Blocked by**: T020
  - **Covers**: AC-10.1, AC-10.2, AC-10.3, AC-10.4
  - **Files**: tests/integration/tasks-access.test.ts (AC-10.1 and AC-10.2 together, as shopping's access test does, so the audit check runs the same list of changes; audit.test.ts is unchanged), tests/e2e/tasks-removal.spec.ts and three helpers in tests/e2e/fixtures.ts (`addCommentTo`, `addSeriesTo`, `rotationOf`), tests/e2e/production/tasks.spec.ts, scripts/seed-tasks.ts and scripts/seed.ts, tests/integration/seed.test.ts, README.md (what the seed gives), docs/architecture/architecture.md (change log)
  - **Acceptance criteria**:
    - Every command and query of [contracts/tasks-module.md](contracts/tasks-module.md) succeeds for House A's admin and adult and is refused for House B's members, removed members and signed-out callers; nothing of House A is returned (SC-005, SC-006).
    - Every command writes the audit log with who, when, before and after.
    - Removing an adult in the app: their Waiting and Accepted tasks are in the open pool, they're out of the rotation, their comments show "former member".
    - Production mode with `tasks` off: `/tasks`, `/tasks/calendar`, `/events` and their sub-pages answer "page not found"; no Tasks or Events in the menu; "+" offers neither.
    - The seed (made-up data, research R12) gives House A open, waiting, accepted, done and cancelled tasks, appointments over the next two weeks, a timed, an all-day and a multi-day event with a guest, a weekly series rotating between the two adults, and a done task with an expense; House B gets nothing. Every seeded task is in exactly one of the lists its status gives (SC-003).
  - **Tests**: integration "007 AC-10.1 every tasks action is refused outside the house's active adults", "007 AC-10.2 every tasks change is in the audit log"; e2e "007 AC-10.3 removing an adult returns their tasks to the open pool and shows former member"; production "007 AC-10.4 with tasks off, every tasks and events page is not found"; seed.test.ts: SC-003 over the seeded tasks.
  - **How to test manually** (preview):
    - As House B, look through Tasks, Calendar and Events: nothing of House A.
    - Remove adult 2 from House A: their tasks are in the open pool, they're out of the rotation, their comments say "former member".
    - Open the seeded calendar for the next two weeks: every kind of item is there.

---

## Phase 13: Release

- [x] T022 Release tasks, events and calendar: run the quickstart and write specs/007-tasks-events/release-notes.md
  - **Blocked by**: T021
  - **Covers**: none (checks SC-001, SC-002, SC-008 on the real thing)
  - **Files**: specs/007-tasks-events/release-notes.md, specs/007-tasks-events/tasks.md, tests/e2e/gallery.spec.ts (the gallery check gets 3 minutes: it was timing out on the iPhone projects in CI)
  - **Acceptance criteria**:
    - Claude's checks: `npm run check:ac` reports every criterion covered; CI green on `main`; production with `tasks` off shows no tasks or events and "page not found" for their addresses; the `tasks-occurrences` migration reached production (Claude has no production database access, so its last run is the owner's check).
    - The owner's checks: quickstart Scenarios 1–10 on a laptop (two browser windows, dev tools at phone size), in Hebrew and English; SC-001 (a to-do from "+" in under 10 seconds) timed; the signed-in production check and the daily job's last run in `homi-prod`. Real-phone checks are in docs/pre-production-checks.md (CLAUDE.md, "Phone-only checks").
    - The owner turns on `tasks` when ready (docs/runbooks/release-switches.md) and runs a real week (SC-008).
  - **Tests**: none new; `check:ac` must pass with every criterion required.
  - **How to test manually**: the release notes' owner section, as in specs 003 and 005.

---

## Dependencies and execution order

| Task | Blocked by |
| --- | --- |
| T001 tasks schema and rules | — |
| T002 module start, status rules, removal | T001 |
| T003 TaskRow, PhotoGrid | — |
| T004 calendar components and layout | — |
| T005 module: to-dos (US1) | T002 |
| T006 task screens, menu, "+" (US1) | T003, T005 |
| T007 module: assigning and answering (US2) | T005 |
| T008 waiting screens and count (US2) | T006, T007 |
| T009 appointments (US3) | T008 |
| T010 all tasks and filters (US4) | T009 |
| T011 module: events (US6) | T009 |
| T012 event screens (US6) | T010, T011 |
| T013 calendar (US5) | T004, T012 |
| T014 "Did this cost anything?" (US8) | T013 |
| T015 comments (US7) | T014 |
| T016 photos (US7) | T015 |
| T017 repeat rule (US9) | T002 |
| T018 series, rotation, job (US9) | T016, T017 |
| T019 just this one / from now on (US9) | T018 |
| T020 repeating screens (US9) | T019 |
| T021 access, audit, removal, switch sweep, seed (US10) | T020 |
| T022 release | T021 |

- Phase 2 must be merged before any screen.
- From T008 the screen tasks form a chain mostly because they edit the same files (`TaskForm.tsx`, the task page, `tasks/page.tsx`, `navigation.ts`); T014 waits for T013 so the money link is built once the task page has settled.
- T016's migration (0018) comes before T018's (0019), so migrations are numbered in the order they merge.
- The repository routine is one task at a time, or a batch when the owner calls `/batch-tasks`.

## Parallel opportunities

- T003 and T004 (components) touch neither the migration nor each other's files, so they can be built while T001–T002 are reviewed.
- T017 (the repeat rule, pure) only needs T002's schemas and can be built any time after it.
- T007 (module) and T006 (screens) touch different files once T005 is merged; so do T011 and T010.

## Implementation strategy

1. **MVP = Phases 2–3**: adults add to-dos, take them from the open pool and mark them done on the preview. Nothing changes in production (switch off).
2. Add US2 and US3 (asking, answering, appointments): with these the WhatsApp group's "who's taking…?" is covered.
3. Then lists and filters, events, the calendar, money, comments and photos, repeating tasks.
4. The US10 sweep and the seed, then the release task. Only the owner turns on `tasks`.

## Notes

- Every task page and action calls `tasksPage()` / `tasksAction()` (T006); links, the menu, the count and "+" check `isReleased("tasks")`. So merging any task into `main` is safe for production.
- Every status change goes through `rules/status.ts`; every date and time through `times.ts`; every repeating date through `rules/occurrences.ts`.
- Tasks never writes finance's tables; the app layer joins them (research R9).
- Architecture docs and decision-log entries go in the task that makes the change (listed in each task's Files).
