# Contract: routes

Addresses added or changed by spec 007. Earlier route contracts still hold for everything else.

- **Gated:** when `tasks` is off in production, the address answers "page not found", and the menu entries and quick-add kinds aren't shown (AC-10.4).
- **Member:** signed in with an active membership; every page is open to admins and adults alike (AC-10.1). Kids have no login.
- **`?back=`:** where to go afterwards, same-site paths only (`safeNext`), as in money.

| Route | Who | Gated | Behaviour | Covers |
| --- | --- | --- | --- | --- |
| `/tasks` | Member | Yes | Tabs "My tasks" (default), "Open pool", "All tasks", "Done", "Calendar" (`?view=mine\|open\|all\|done`). "My tasks" starts with "Waiting for my answer" (Accept, Decline). "All tasks" and "Done" have filters (`?assignee=&for=&status=&type=`) and "Clear". Each row: title, type, when, assignee's name and colour or "Open", for whom, "Overdue", "Declined by <name>", the event's name. Link to "Deleted". | AC-1.2, 1.11, 2.2, 2.5, 2.7, 4.1–4.4 |
| `/tasks/new?type=&event=&back=` | Member | Yes | The task form, title focused; type, date (and times for an appointment), assignee on the first screen; for whom, description, location, event, repeat below. | AC-1.1, 1.4, 1.5, 2.1, 3.1, 6.3, 9.1 |
| `/tasks/[id]` | Member | Yes | One task: its fields, status, who asked, "Waiting for <name>", the buttons its status allows (I'll take it, Accept, Decline with a reason, Mark done, Not done after all, Cancel, Delete), the event, the repeat rule, comments, photos, its expenses from money. After "Mark done", "Did this cost anything?" (when `finance` is released). A deleted task says so, with "Deleted tasks" (spec 008, AC-2.7). | AC-1.3, 1.6–1.8, 1.10, 2.3–2.8, 6.4, 7.1–7.4, 8.1, 8.3, 8.4, 9.3, 9.5 |
| `/tasks/[id]/edit?scope=` | Member | Yes | The task form with its values. For an occurrence, saving asks "Just this one" or "From now on". Changing the type asks before dropping fields. | AC-1.9, 2.6, 3.3, 9.6 |
| `/tasks/deleted` | Member | Yes | Deleted tasks (a series deleted "from now on" as one item), newest first, with "Restore". | AC-1.10, 9.7 |
| `/tasks/calendar?view=week\|month&date=` | Member | Yes | Week (default) or month; previous, next, "Today". Appointments in the assignee's colour, to-dos on their day, events at their time or as bars, Done faded, later repeating dates faded. Month: "+N more" opens the day. Each item opens its task or event. | AC-5.1–5.6, 9.2 |
| `/events` | Member | Yes | Upcoming events, soonest first; "Past" (`?past=1`), newest first. Link to "Deleted". | AC-6.5 |
| `/events/new?back=` | Member | Yes | The event form: title, kind (time slot, all day, days), dates and times, location, participants (members and guests), note. | AC-6.1, 6.2 |
| `/events/[id]` | Member | Yes | One event: its fields, participants (guests marked), its tasks with status and assignee, "+ Task" (`/tasks/new?event=`), "Link a task", photos, Edit, Delete. No owner, no status. | AC-6.3, 6.4, 6.7, 7.3, 7.4 |
| `/events/[id]/edit` | Member | Yes | The event form with its values. | AC-6.6 |
| `/events/deleted` | Member | Yes | Deleted events with "Restore". | AC-6.6 |
| `/money/expenses/new?task=&back=` | Member | (finance) | Money's form, prefilled from the task when `task` names a task of the house (and `tasks` is released): title, Home maintenance, payer, today. An unknown or foreign task id is ignored. | AC-8.2, 8.3 |
| `/money/expenses/[id]` | Member | (finance) | For an expense with source `task`: "came from: task", linking to `/tasks/<id>` while `tasks` is released. | AC-8.3 |
| `/photos/<house>/tasks/…`, `/photos/<house>/events/…` | Member | No | Served with the person's session; refused outside the house. | AC-7.5 |
| Frame (menu, "+") | Member | Partly | Tasks (after Today, before Money) with the number waiting for my answer; Events with the house's items; "+" offers Task and Event. | AC-1.5, 2.2, 4.5, 6.5, 10.4 |
| `POST /api/jobs/tasks-occurrences` | Job secret | No | Adds the occurrences that have come within 60 days, for every house. Running it twice adds nothing. | AC-9.2 |
