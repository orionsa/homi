# Quickstart: validating tasks, events and calendar

How to check the finished feature by hand. Each task's pull request has its own "How to test"; this is the whole tour, for the release.

## Before you start

- A preview link (or `npm run dev` locally after `npm run db:reset && npm run seed`), where every switch is on.
- Two signed-in phones (or a phone and a computer): House A's first adult and second adult, using the test logins from your own `.env.local`. A third login in House B for the isolation check.
- Language: run once in Hebrew and once in English.

## Scenario 1 — the open pool (US1)

1. As adult 1, tap "+" → Task. Type "Fix the sink", set Thursday, save without an assignee. Time it: under 10 seconds (SC-001).
2. As adult 2, open Tasks → Open pool: "Fix the sink" is there. Tap "I'll take it": it moves to My tasks, Accepted.
3. As adult 1, mark it done (any adult may). It moves to Done with who and when. Tap "Not done after all": back to Accepted.
4. Add another task and cancel it: it's in Done marked "Cancelled". Delete a third, tap "Undo"; delete it again and restore it from "Deleted".
5. Add a to-do due yesterday: it's marked "Overdue".

## Scenario 2 — asking and answering (US2)

1. As adult 1, add "Take Noam to the dentist" assigned to adult 2. It shows "Waiting for <adult 2>", without Accept or Decline.
2. As adult 2: the menu's Tasks shows 1; Tasks starts with "Waiting for my answer". Accept it: it's in My tasks.
3. Adult 1 assigns another one; adult 2 declines with "I'm abroad that week". It's in the Open pool with "Declined by <adult 2>" and the reason; adult 1 sees the same on the task.
4. Reassign an accepted task to adult 1 from adult 2's phone: it's Waiting for adult 1.
5. Both phones on one open task: tap "I'll take it" on both. One wins; the other is told someone just took it.

## Scenario 3 — appointments (US3)

1. Add an appointment Tuesday 16:00–16:30 at "Herzl 1 clinic", for a kid. It shows day/month/year and 24-hour time.
2. Change it to a to-do: Homi asks before dropping the time and place.
3. Try an end time before the start: refused.

## Scenario 4 — lists and filters (US4)

1. Open My tasks, Open pool, All tasks and Done; check each against the statuses.
2. In All tasks, filter by for whom (a kid), then also by type; tap "Clear".

## Scenario 5 — the calendar (US5)

1. Calendar → week: appointments at their time in their assignee's colour, an open one neutral with "Open", to-dos on their day, a done one faded. The week starts on Sunday.
2. Next week, previous, "Today". Month view: a busy day shows "+N more"; tap it to see all.
3. Tap an appointment and an event: each opens.
4. On a computer: the week shows seven columns.

## Scenario 6 — events (US6)

1. "+" → Event: "Hotel vacation", days 3–7 of next month, all four members and a guest "Grandma". On the calendar: a bar across the days.
2. Add a timed event and an all-day event.
3. Inside the vacation add "Book the hotel" (assigned to you) and "Pack the car" (open). Both are in Tasks with the event's name. Link an existing task, then unlink it.
4. Events: upcoming soonest first; Past. Delete the vacation: its tasks stay without the name; restore it: the name is back.

## Scenario 7 — comments and photos (US7)

1. On a task, add two photos (camera and gallery) and a comment. As the other adult, see them and reply.
2. Edit your comment ("edited" shows), delete it. You can't edit the other adult's comment.
3. Remove a photo, tap "Undo". Try an 11th photo: refused.
4. As House B, open a photo's address from House A: refused (AC-7.5).

## Scenario 8 — "Did this cost anything?" (US8)

1. Mark a task done: "Did this cost anything?". Tap Yes: money's form with the title, Home maintenance, the assignee, today. Enter ₪45 and save.
2. The expense says "came from: task" and links back; the task shows the expense. Delete the expense in money: the task shows it as deleted.
3. Mark another done, tap No: nothing is created. Open the form and leave without saving: nothing is created.

## Scenario 9 — repeating and rotation (US9)

1. Add "Take out the trash", weekly on Sunday and Wednesday, rotating between adult 1 and adult 2.
2. Each adult accepts one of their turns: all their turns become Accepted.
3. Reassign one occurrence to the other adult: only that one changes.
4. Edit one "Just this one", then another "From now on" (change the title): later ones change, the earlier and the one changed alone don't.
5. In month view, go three months ahead: the dates still show, faded.
6. Delete "From now on", then restore it from "Deleted".

## Scenario 10 — access and the switch (US10)

1. As House B: no House A task, event, comment or photo anywhere.
2. Remove adult 2 from House A (on a preview): their Waiting and Accepted tasks are in the Open pool, they're out of the rotation, and their comments show "former member".
3. Production with `tasks` off: `/tasks`, `/events` and `/tasks/calendar` are "page not found"; no Tasks or Events in the menu; "+" offers neither.
