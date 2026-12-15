# Contract: the `tasks` module

What `src/modules/tasks/index.ts` offers. Everything else in the module is private (constitution II). Every function takes the request's transaction first, finds the caller's house and member itself (`requireMember`), and validates its input with Zod. A refusal is a `TaskError` with a code; pages show its translated message.

## Commands

| Function | Does | Covers |
| --- | --- | --- |
| `createTask(tx, input)` | A to-do or appointment; with `repeat`, a series and its occurrences up to 60 days ahead. Status from the assignee (R2). | AC-1.1, 1.2, 1.4, 2.1, 3.1, 6.3, 9.1, 9.2, 9.4 |
| `updateTask(tx, id, input, scope?)` | Changes fields; a change of assignee follows the status table; a change of type drops fields only with `confirmDrop`. For an occurrence, `scope` is `one` or `later`. | AC-1.9, 2.6, 3.3, 6.4, 9.6 |
| `takeTask(tx, id)` | "I'll take it": Open → Accepted for the caller. `changed` if it isn't Open any more. | AC-1.3 |
| `answerTask(tx, id, { answer, reason?, seenStatus })` | Accept or decline by the assignee. Accepting an occurrence accepts the series. | AC-2.3, 2.4, 9.3 |
| `markDone(tx, id, { seenStatus })` / `undoDone(tx, id)` | Any adult, any task before Done. | AC-1.6, 1.7, 9.5 |
| `cancelTask(tx, id, { seenStatus })` | Any adult. | AC-1.8 |
| `deleteTask(tx, id, scope?)` / `restoreTask(tx, id)` | Soft delete; for an occurrence, `one` or `later`. Restore brings back what was deleted together. | AC-1.10, 9.7 |
| `addComment`, `updateComment`, `deleteComment` | Author-only edit and delete. | AC-7.1, 7.2 |
| `addPhoto(tx, { taskId \| eventId, file })`, `removePhoto`, `restorePhoto` | Stores through the bucket with the person's session, then the row; at most 10. | AC-7.3, 7.4 |
| `createEvent`, `updateEvent`, `deleteEvent`, `restoreEvent` | Events and their participants. | AC-6.1, 6.2, 6.6 |
| `releaseMemberTasks(tx, memberId)` | Called by the remove and leave actions before identity's change: Waiting and Accepted tasks to Open, out of rotations. | AC-10.3 |
| `createUpcomingOccurrences(tx, today?)` | The job: for every house, occurrences within 60 days. Idempotent. | AC-9.2 |

## Queries

| Function | Returns | Covers |
| --- | --- | --- |
| `listTasks(tx, view, filters)` | Rows for one tab, in the order of R6. | AC-4.1–4.4 |
| `listWaitingForMe(tx)` / `countWaitingForMe(tx)` | The caller's Waiting tasks / their number. | AC-2.2 |
| `getTask(tx, id)` | One task with everything its page shows, the actions its status allows the caller, comments, photos and the series rule. | AC-2.5, 2.7, 7.1 |
| `getTaskForExpense(tx, id)` | Title, assignee and whether it exists in the caller's house, for money's form. | AC-8.2, 8.3 |
| `getCalendar(tx, from, to)` | Tasks, events and later repeating dates in the range, with colours. | AC-5.1–5.6 |
| `listEvents(tx, { past })` / `getEvent(tx, id)` | Events; one event with participants, tasks and photos. | AC-6.3, 6.5 |
| `listDeletedTasks(tx)` / `listDeletedEvents(tx)` | For "Deleted". | AC-1.10, 6.6, 9.7 |

## Pure functions (also exported for the pages and tests)

- `rules/status.ts`: `nextStatus(status, action, …)` and `allowedButtons(task, callerId)` (as built in T002; called `allowedActions` in the plan).
- `rules/occurrences.ts`: `occurrenceDates(rule, from, to)`, the dates from `from` to `to` (house days, both included) with their numbers in the series, and `rotationAssignee(n, rotation)`. No time zone: the rule and the range are plain days in the house's calendar, so summer time can't move a date; an appointment's time is put on the house's clocks afterwards by `zonedMoment`.
- `rules/calendar-layout.ts`: places bars and items in week and month views.

## Error codes (`TaskError`)

`not-allowed` (a newcomer or removed member, or the database's row rules refused), `not-found`, `changed` (with the current status and member), `not-assignee`, `not-adult`, `not-author`, `too-many-photos`, `bad-times`, `type-change-needs-confirm`, `series-scope-needed`, `invalid` (an input check, in the app or the database). Any other database refusal is a fault and fails loudly, as in finance and shopping. *(As built in T002: `refused` became `not-allowed` and `invalid`, like the other modules.)*

## Calls into other modules

- **identity:** `getCurrentMember`, `getMemberLabels`, `listActiveMemberIds`, `listHousesForJobs`.
- **finance:** none from the module. The app layer calls `finance.findDefaultCategory`, `finance.listCategories`, `finance.createExpense(tx, input, { source: "task", sourceId })` and `finance.listExpensesBySource("task", ids)` (R9).
