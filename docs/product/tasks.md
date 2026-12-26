# Tasks and calendar

Tasks replace the WhatsApp group: every household job has a clear owner, a status and a reminder. Shared rules (soft delete, "just this one / from now on") are in the [overview](00-overview.md#rules-shared-by-every-domain). Notifications that tasks send are listed in [notifications.md](notifications.md#catalog).

## Change log

- 2026-11-30: Created from the agreed product plan.
- 2026-12-14: Any adult can mark any task done; until notifications exist, a decline shows on the task, tasks waiting for an answer are listed first in Tasks, and reminders are added with notifications (spec 007) (product owner).
- 2026-12-16: The reminder field arrives with notifications, starting from the house's default (spec 008) (product owner).
- 2026-12-19: Renewal tasks from documents are ordinary to-dos; marking one done asks "Renewed until?" (spec 010, accepted with the spec; plan).
- 2026-12-26: Google Calendar sync (phase 2): a separate "Homi" calendar, accepted appointments and events, one way (spec 013) (product owner).
- 2026-12-26: Google Calendar sync in more detail: what an entry holds, which appointments it includes, and what happens when it stops or is disconnected (spec 013, accepted with the spec; plan).

## Two kinds of task

| | Appointment | To-do |
| --- | --- | --- |
| When | Date and start time, optional end time | Optional due date |
| Examples | Doctor, school meeting, after-school class | Fix the sink, buy a birthday gift |
| Location | Optional | None |
| Where it shows | Calendar, Today, task lists | Task lists; on the calendar on its due date |

## Task fields

- Title and type (appointment or to-do)
- **Assignee:** optional, at most one person
- **For whom:** optional, any number of members, kids included ("Take Noam and Yael to the doctor")
- Description
- Photos and files (a photo of the broken thing, a doctor's referral)
- Comments
- Reminder: the house's default (one day before unless the house changes it), editable per task, can be turned off; choices and times in [notifications.md](notifications.md#reminders)
- Repeat rule
- Linked event (optional, see [events.md](events.md))
- Created by

## Statuses

| Status | Meaning |
| --- | --- |
| Open | No assignee; waiting in the open pool |
| Waiting for confirmation | Assigned to someone else, who hasn't answered yet |
| Accepted | The assignee owns it |
| Done | Finished |
| Cancelled | No longer needed |

**Transitions**

- New task with no assignee → Open.
- Assigning someone else → Waiting for confirmation. They can accept or decline from the notification itself.
- Assigning yourself → Accepted (no confirmation).
- "I'll take it" from the open pool → Accepted.
- Accept → Accepted.
- Decline → Open (back to the pool), and whoever assigned it is notified, with an optional reason.
  Until notifications exist, the decline and its reason show on the task and on its row in the open pool.
- Reassigning at any time → Waiting for confirmation for the new assignee.
- Marking done → Done. Any adult can mark any task done, open-pool tasks included; Homi records who did it.
- Any adult can cancel a task at any stage → Cancelled.

## Open pool

A task with no assignee waits in the open pool, where anyone can tap "I'll take it." If it's due within **2 days** and still has no assignee, all adults get a notification.

## Repeating tasks

- Daily, weekly (on chosen days), monthly (on a date, or "second Tuesday") or yearly.
- Optionally every N days, weeks or months.
- Ends never, on a date, or after a number of times.
- Each occurrence has its own status, and its own assignee if needed.
- Accepting a repeating task accepts all its occurrences. With rotation, each member accepts once for all their turns.
- **Rotation:** a repeating task can alternate between chosen members in a set order (taking out the trash). Each occurrence goes to the next person in turn, who gets the usual confirmation request (once, see above). To skip or swap a turn, reassign that one occurrence.
- Editing asks **"just this one"** or **"from now on."**

## Renewal tasks

A document's expiry creates a to-do in the open pool, titled by its type ("Renew: Car insurance") and linked to the document ([documents.md](documents.md#turning-into-a-task)). It works like any task. Marking it done asks "Renewed until?" first, then "Did this cost anything?" unless the document is linked to a recurring bill.

## From task to expense

When a task is marked done, the app asks "Did this cost anything?" Yes opens a prefilled expense: the task title as description, a suggested category (usually Home maintenance) and the assignee as payer. One tap skips it. The expense keeps a link back to the task. (Expense rules: [finance.md](finance.md#expenses).)

## Views

- **Today:** today's appointments, what's due, what's waiting for my answer (see [ui-ux.md](ui-ux.md#today-screen)).
- **My tasks**, **Open pool** and **All tasks**, filtered by assignee, for whom, status or type.
- **Calendar:** week and month view. Appointments in their assignee's colour, plus events ([events.md](events.md#on-the-calendar)).
- **Done:** history of finished tasks.

## Phase 2

**Google Calendar sync** ([spec 013](../../specs/013-calendar-sync/spec.md)): any adult can connect their own Google Calendar. Appointments they've accepted (or assigned to themselves) appear there in a separate "Homi" calendar and update when changed in the app, along with the [events](events.md#on-the-calendar) they take part in. To-dos don't. It goes one way: changes made in Google Calendar don't reach Homi, and the next change in Homi overwrites them.

- **What's included:** from the day they connect on. A done appointment stays; one that's cancelled, deleted, reassigned or returned to the open pool leaves. Each occurrence of a repeating appointment is its own entry.
- **What an entry holds:** the title, time, location and a link to Homi, and nothing else. No Google reminders, since Homi sends its own. An appointment with no end time shows as 1 hour.
- **When it stops:** if the "Homi" calendar was deleted or Homi's access withdrawn, or Google couldn't be reached for 24 hours, Homi [tells the adult once](notifications.md#catalog).
- **Stopping:** disconnecting (in Profile), leaving or being removed from the house, deleting the house or erasing the account removes the "Homi" calendar from their Google account.
