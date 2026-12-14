# Feature Specification: Tasks, events and calendar

**Feature Branch**: `007-tasks-events/spec`

**Created**: 2026-12-14

**Status**: Clarified, waiting for the product owner's approval

**Input**: User description: "Spec 007: Tasks, events and calendar (Phase 1, milestone 2), from docs/product/tasks.md and docs/product/events.md. Owner decisions 2026-12-14: (1) one spec covering tasks (to-dos and appointments, assignee, for whom, statuses, open pool, "I'll take it", accept/decline), events (participants incl. guests, time slot / all day / multi-day, linked tasks), calendar (week and month views, appointments in the assignee's colour, events as bars), task views (My tasks, Open pool, All tasks with filters, Done), repeating tasks with rotation as a later story in the same spec, and "Did this cost anything?" to a prefilled expense linked to the task. (2) Notifications are NOT built here: in-app only — accept/decline on the task itself and a "Waiting for my answer" list; reminders, the 2-day open-pool alert and comment alerts are added by the later notifications spec. (3) Comments and photos on tasks and events are in; files such as PDFs come later with documents. The Today screen belongs to the notifications + Today spec. Behind a release switch. Align with spec 006 app frame (sidebar/drawer, "+" quick add)."

**Sources**: [tasks.md](../../docs/product/tasks.md), [events.md](../../docs/product/events.md), [finance.md](../../docs/product/finance.md) (expenses, "came from"), [houses-and-members.md](../../docs/product/houses-and-members.md) (roles, removing a member), [notifications.md](../../docs/product/notifications.md), [ui-ux.md](../../docs/product/ui-ux.md), [00-overview.md](../../docs/product/00-overview.md), [data-model.md](../../docs/architecture/data-model.md) (tasks), [spec 003](../003-money/spec.md), [spec 005](../005-shopping/spec.md), [spec 006](../006-app-shell/spec.md), [constitution](../../.specify/memory/constitution.md).

## Overview

Today household jobs live in a WhatsApp group ("who's taking Noam to the dentist?") and appointments are placeholders in a phone calendar. Nobody knows for sure who agreed to what. This spec moves them into Homi:

- **tasks** with at most one owner and a clear status: a **to-do** (fix the sink) or an **appointment** (dentist on Tuesday at 16:00);
- an **open pool** of tasks nobody has taken yet, where anyone taps "I'll take it";
- asking someone to take a task, and their **accept or decline**, with a **"Waiting for my answer"** list instead of a phone notification for now;
- **events** the household attends (a vacation, a holiday meal), with participants and guests, and tasks linked to them;
- a **calendar** with week and month views, in each member's colour;
- **comments and photos** on tasks and events;
- **"Did this cost anything?"** when a task is done, opening a prefilled expense in money;
- **repeating tasks**, with **rotation** between members (taking out the trash).

**Actors**

- **Adult**: an admin or adult member. Both use tasks and events the same way ([houses-and-members.md](../../docs/product/houses-and-members.md#roles)); in phase 1 every member with a login is one of them.
- **Kid**: a profile without a login. Can be "for whom" on a task and a participant in an event, but never an assignee, and never signs in.
- **Product owner**: approves the spec and the plan and tests the finished feature on a preview link.

## Clarifications

### Session 2026-12-14

- Q: Is this one spec, or do events get their own? → A: One spec: tasks, events and the calendar.
- Q: What happens before the notifications spec exists? → A: Everything stays inside the app: Accept and Decline on the task itself and a "Waiting for my answer" list. Reminders, the 2-day open-pool alert and comment alerts come with the notifications spec. (AC-2.2, FR-022)
- Q: Which of photos, files and comments are in? → A: Comments and photos; files such as PDFs come later, with documents. (User Story 7)
- Q: Who can mark a task done? → A: Any adult, on any task that isn't Done or Cancelled, open-pool tasks included; Homi records who did it. (AC-1.6)
- Q: How does the person who asked learn their task was declined, before notifications exist? → A: Only on the task: "Declined by <name>" with the reason, shown on the task and on its row in the open pool. (AC-2.5)
- Q: Is the reminder field shown before reminders are sent? → A: No. The notifications spec adds it, set to one day before for every existing task and event. (AC-1.1, AC-6.1)

Everything marked *(default assumed; confirm or change)* is a proposed answer the product docs don't give.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - To-dos and the open pool (Priority: P1)

An adult notices the bathroom sink is dripping. They tap "+", choose "Task", type "Fix the sink", set it due Thursday and save without choosing anyone. It goes to the open pool. That evening their partner opens Tasks, sees it in the open pool, taps "I'll take it", and on Thursday marks it done.

**Why this priority**: This replaces the WhatsApp group for jobs. Everything else in this spec builds on a task with an owner and a status.

**Independent Test**: On a preview link, as House A's first adult, add a to-do with no assignee and a due date; as the second adult, see it in the open pool, take it, see it in "My tasks", mark it done and see it in "Done". Add another, cancel it, delete one and restore it.

**Acceptance Scenarios**:

1. **AC-1.1** — **Given** an adult, **When** they add a to-do (from "+" or from Tasks), **Then** it has a title (required, up to 100 characters), an optional due date, an optional assignee (one adult of the house), optional "for whom" (any members, kids included), and an optional description (up to 2,000 characters); it records who created it. There is no reminder field yet: the notifications spec adds it, set to one day before for every existing task (product owner, 2026-12-14).
2. **AC-1.2** — **Given** a new task with no assignee, **When** it is saved, **Then** its status is Open and it appears in the open pool for every adult of the house.
3. **AC-1.3** — **Given** an open task, **When** an adult taps "I'll take it", **Then** they become its assignee and its status is Accepted, with no confirmation step.
4. **AC-1.4** — **Given** an adult adding or editing a task, **When** they choose themself as assignee, **Then** the status is Accepted straight away.
5. **AC-1.5** — **Given** "+" on any members' screen (spec 006, AC-1.6), **When** an adult chooses "Task", **Then** quick add opens with the title focused and the most common fields (type, date, assignee) on the same screen, so a to-do can be saved in under 10 seconds ([ui-ux.md](../../docs/product/ui-ux.md)).
6. **AC-1.6** — **Given** a task that is not Done or Cancelled, **When** an adult marks it done, **Then** its status is Done, with who marked it and when, and it moves to "Done". Any adult can do this on any task, open-pool tasks and tasks assigned to someone else included (product owner, 2026-12-14).
7. **AC-1.7** — **Given** a task marked done by mistake, **When** an adult taps "Not done after all", **Then** it goes back to the status it had before, and the "Did this cost anything?" expense, if one was created, stays (it is deleted in money like any expense). *(default assumed; confirm or change)*
8. **AC-1.8** — **Given** a task at any stage before Done, **When** any adult cancels it, **Then** its status is Cancelled and it leaves the open pool, "My tasks" and the calendar; it is listed in "Done" with the mark "Cancelled".
9. **AC-1.9** — **Given** any task, **When** any adult edits its fields, **Then** the change shows everywhere; changing the assignee follows the rules in User Story 2.
10. **AC-1.10** — **Given** any task, **When** an adult deletes it, **Then** it disappears from every list and the calendar, a message offers "Undo" for a few seconds, and it can be restored from "Deleted" in Tasks, unchanged.
11. **AC-1.11** — **Given** a to-do whose due date has passed and that is not Done or Cancelled, **When** it is shown, **Then** it is marked "Overdue". *(default assumed; confirm or change)*

---

### User Story 2 - Asking someone, and answering (Priority: P1)

An adult creates "Take Noam to the dentist" and assigns it to their partner. The partner opens Tasks and sees it under "Waiting for my answer", with Accept and Decline. They decline with "I'm abroad that week"; the task goes back to the open pool, and the person who asked can see why.

**Why this priority**: "Who agreed to what" is the core problem of the WhatsApp group. Without the notifications spec, the "Waiting for my answer" list is how someone learns they were asked.

**Independent Test**: On a preview link, as House A's first adult, assign a task to the second adult. As the second adult, see it in "Waiting for my answer" (and its count in the menu), accept it; then for another task, decline with a reason. As the first adult, see the decline and the reason. Reassign an accepted task and see it go back to waiting.

**Acceptance Scenarios**:

1. **AC-2.1** — **Given** an adult adding or editing a task, **When** they assign another adult, **Then** its status is "Waiting for confirmation", and it shows who asked.
2. **AC-2.2** — **Given** an adult with tasks waiting for their answer, **When** they open Tasks, **Then** "Waiting for my answer" is shown first, with Accept and Decline on each task, and the menu item Tasks shows how many are waiting. *(the count in the menu: default assumed; confirm or change)*
3. **AC-2.3** — **Given** a task waiting for an adult's answer, **When** they accept, **Then** its status is Accepted and it moves to their "My tasks".
4. **AC-2.4** — **Given** a task waiting for an adult's answer, **When** they decline, optionally with a reason (up to 200 characters), **Then** it goes back to Open with no assignee, in the open pool.
5. **AC-2.5** — **Given** a declined task, **When** the adult who assigned it looks, **Then** they can see it on the task, and on its row in the open pool: "Declined by <name>" with the reason, until someone takes or assigns the task. There is no separate "Declined" section; the notifications spec adds the notification (product owner, 2026-12-14).
6. **AC-2.6** — **Given** a task in any status before Done, **When** an adult reassigns it to another adult, **Then** it is "Waiting for confirmation" for the new assignee; reassigning to themself makes it Accepted; removing the assignee makes it Open.
7. **AC-2.7** — **Given** a task waiting for someone, **When** anyone other than the assignee views it, **Then** they see "Waiting for <name>", without Accept or Decline.
8. **AC-2.8** — **Given** any action in this story, **When** it is done, **Then** the person who did it is never shown it as news (overview: nobody is notified of their own action).

---

### User Story 3 - Appointments (Priority: P1)

An adult adds "Dentist for Noam", Tuesday 16:00 to 16:30, at the clinic on Herzl Street, for Noam, assigned to themself.

**Why this priority**: Appointments replace the calendar placeholders and drive the calendar view.

**Independent Test**: On a preview link, add an appointment with a start time, an end time, a location and a kid as "for whom"; see it in "My tasks" and on the calendar at its time; change its time; add one with no end time.

**Acceptance Scenarios**:

1. **AC-3.1** — **Given** an adult adding a task, **When** they choose "Appointment", **Then** it needs a date and a start time, and has an optional end time (after the start, on the same day) and an optional location (up to 200 characters), plus the fields of AC-1.1.
2. **AC-3.2** — **Given** an appointment, **When** it is shown anywhere, **Then** its date and time are in the house time zone, as day/month/year and 24-hour time.
3. **AC-3.3** — **Given** a task, **When** an adult changes its type between to-do and appointment, **Then** the fields change to match (a due date becomes the appointment's date and needs a start time; the time and location are dropped when it becomes a to-do), after a confirmation if anything would be dropped.

---

### User Story 4 - Task lists and history (Priority: P2)

An adult wants to see everything still to do in the house that is for Yael. They open "All tasks" and filter by "for whom: Yael".

**Why this priority**: The open pool and "My tasks" (User Stories 1–2) cover daily use; filters and history help as the number of tasks grows.

**Independent Test**: On a preview link with House A's seeded tasks, open "My tasks", "Open pool", "All tasks" and "Done"; filter "All tasks" by assignee, for whom, status and type, and clear the filters.

**Acceptance Scenarios**:

1. **AC-4.1** — **Given** an adult in Tasks, **When** they switch between "My tasks", "Open pool", "All tasks" and "Done", **Then** each shows its tasks: "My tasks" those assigned to them and Accepted; "Open pool" the Open ones; "All tasks" every task not Done or Cancelled; "Done" Done and Cancelled tasks, newest first.
2. **AC-4.2** — **Given** "My tasks", "Open pool" or "All tasks", **When** it is shown, **Then** tasks are in order of when they're due (appointment time or due date), soonest first, with undated to-dos last, newest first among them. *(default assumed; confirm or change)*
3. **AC-4.3** — **Given** "All tasks" or "Done", **When** an adult filters by assignee, for whom, status or type, **Then** only matching tasks show, the filters can be combined, and one tap clears them.
4. **AC-4.4** — **Given** a task in any list, **When** it is shown, **Then** it shows its title, type, when it's due, the assignee's name and colour (or "Open"), and the "for whom" members.
5. **AC-4.5** — **Given** Tasks in the app's menu, **When** an adult opens it, **Then** it is listed after Today and before Money (ui-ux.md), and the calendar is part of Tasks (User Story 5).

---

### User Story 5 - The calendar (Priority: P2)

On Sunday evening an adult opens the calendar's week view and sees the week's appointments in each assignee's colour, the to-dos due each day, and the vacation as a bar across Wednesday to Saturday.

**Why this priority**: The calendar replaces the phone calendar placeholders, but the task lists already show what's coming.

**Independent Test**: On a preview link with House A's seeded tasks and events, open the week view and the month view, move to the next and previous week and month and back to today, and open a task and an event from the calendar.

**Acceptance Scenarios**:

1. **AC-5.1** — **Given** an adult in Tasks, **When** they open the calendar, **Then** they can switch between a week view and a month view, move to the previous or next week or month, and go back to today; the week starts on Sunday. *(Sunday: default assumed; confirm or change)*
2. **AC-5.2** — **Given** an appointment that is not Cancelled, **When** the calendar shows its day, **Then** it is at its time in its assignee's colour, or in a neutral colour with "Open" when it has no assignee; Done appointments are shown faded.
3. **AC-5.3** — **Given** a to-do with a due date that is not Cancelled, **When** the calendar shows that day, **Then** it is listed on that day, apart from timed items.
4. **AC-5.4** — **Given** an event, **When** the calendar shows its days, **Then** a timed event is shown at its time, and an all-day or multi-day event as a bar across its days ([events.md](../../docs/product/events.md#on-the-calendar)).
5. **AC-5.5** — **Given** any item on the calendar, **When** an adult taps it, **Then** the task or event opens.
6. **AC-5.6** — **Given** the month view on a phone, **When** a day has more items than fit, **Then** it shows how many more, and tapping the day lists them all.

---

### User Story 6 - Events (Priority: P2)

An adult adds "Hotel vacation", 3–7 December, all day, at the hotel in Eilat, with all four members and "Grandma" as a guest. Inside it they add the tasks "Book the hotel" (assigned to themself) and "Pack the car" (open).

**Why this priority**: Events matter for planning, but tasks and the calendar work without them.

**Independent Test**: On a preview link, add a multi-day event with members and a guest, a timed event, and an all-day event; add two tasks inside the multi-day event and see them in Tasks; see the events in the events list and on the calendar; delete one and restore it.

**Acceptance Scenarios**:

1. **AC-6.1** — **Given** an adult, **When** they add an event (from "+" or the events list), **Then** it has a title (required, up to 100 characters), a date that is a time slot (date, start time, optional end time), all day (one date) or a range of days (start and end date, the end after the start), an optional location (up to 200 characters), participants and an optional note (up to 2,000 characters). There is no reminder field yet: the notifications spec adds it, set to the day before (product owner, 2026-12-14).
2. **AC-6.2** — **Given** an event's participants, **When** an adult picks them, **Then** they can choose any members of the house (kids included) and add guests as plain names (up to 60 characters each), who have no account.
3. **AC-6.3** — **Given** an event, **When** an adult adds a task from it, **Then** it is an ordinary task (User Stories 1–3) linked to the event, shown inside the event with its status and assignee, and in Tasks with the event's name.
4. **AC-6.4** — **Given** an existing task, **When** an adult links it to an event or removes the link, **Then** it shows inside the event, or no longer does; the task itself is not changed.
5. **AC-6.5** — **Given** the app's menu, **When** an adult opens "Events", **Then** they see upcoming events soonest first and can switch to past events, newest first; Events is listed in the menu with the house's items (ui-ux.md).
6. **AC-6.6** — **Given** an event, **When** any adult edits or deletes it, **Then** the change shows everywhere; a deleted event can be restored from "Deleted" in Events, and its linked tasks stay in Tasks (without the event's name while it's deleted, and with it again once it's restored).
7. **AC-6.7** — **Given** an event, **When** it is shown, **Then** it has no owner and no status; nothing marks it done.

---

### User Story 7 - Comments and photos (Priority: P3)

The adult who took "Fix the sink" adds a photo of the broken tap and comments "Need a new washer, buying one tomorrow". Their partner replies in a comment.

**Why this priority**: Useful for talking about a job without WhatsApp, but tasks work without it. Files such as PDFs come later, with documents.

**Independent Test**: On a preview link, add two photos and a comment to a task, and a photo to an event; as the other adult, see them and reply; edit and delete your own comment; remove a photo.

**Acceptance Scenarios**:

1. **AC-7.1** — **Given** a task, **When** an adult writes a comment (up to 1,000 characters), **Then** it is shown on the task, oldest first, with the author's name, photo and when it was written.
2. **AC-7.2** — **Given** a comment, **When** its author edits or deletes it, **Then** the change shows, an edited comment is marked "edited", and only the author can do it. *(default assumed; confirm or change)*
3. **AC-7.3** — **Given** a task or an event, **When** an adult adds photos (from the camera or the phone's photos), **Then** each is made smaller on the phone as other photos in Homi are, at most 10 per task or event, and shown as thumbnails that open full size. *(the limit of 10: default assumed; confirm or change)*
4. **AC-7.4** — **Given** a photo on a task or event, **When** any adult removes it, **Then** it disappears, with "Undo" for a few seconds.
5. **AC-7.5** — **Given** a photo or comment, **When** someone outside the house tries to see it, even with its address, **Then** they are refused.

---

### User Story 8 - "Did this cost anything?" (Priority: P2)

The adult who fixed the sink marks it done. Homi asks "Did this cost anything?". They tap Yes: a new expense opens with "Fix the sink" as its description, Home maintenance as its category and them as payer. They enter ₪45 and save. In money, the expense says "came from: task" with a link back.

**Why this priority**: It connects tasks to money (overview, "How the domains connect"), but expenses can already be added by hand.

**Independent Test**: On a preview link with the `finance` switch on, mark a task done, answer Yes, save the prefilled expense and see it in money with a link back to the task; mark another done and skip with one tap.

**Acceptance Scenarios**:

1. **AC-8.1** — **Given** an adult marking a task done, **When** it is saved, **Then** Homi asks "Did this cost anything?" with "Yes" and "No", and "No" (one tap) closes it with nothing created.
2. **AC-8.2** — **Given** "Yes", **When** the expense form opens, **Then** it is the money feature's expense form (spec 003) with the task's title as description, Home maintenance as category (or the house's first visible category if Home maintenance is hidden or deleted), the task's assignee as payer (the person marking it done when there is no assignee) and today's date in the house time zone; every field can be changed.
3. **AC-8.3** — **Given** the prefilled form, **When** it is saved, **Then** the expense has source "task" with a link back to the task, shown as "came from: task" in money, and the task shows a link to its expense; leaving the form without saving creates nothing.
4. **AC-8.4** — **Given** an expense created from a task, **When** it is edited or deleted in money, **Then** it behaves like any expense (spec 003, User Story 1), and the task's link shows the expense's current state.
5. **AC-8.5** — **Given** production with the `finance` switch off, **When** a task is marked done, **Then** Homi does not ask.

---

### User Story 9 - Repeating tasks and rotation (Priority: P3)

An adult creates "Take out the trash", every Sunday and Wednesday, rotating between the two adults. Each adult accepts once; from then on each occurrence is theirs on their turn. One week they swap a turn by reassigning that one occurrence.

**Why this priority**: Agreed as a later story in this spec (product owner, 2026-12-07); one-off tasks come first.

**Independent Test**: On a preview link, create a weekly repeating task with rotation between House A's two adults; as each adult accept it once and see their future turns accepted; reassign one occurrence; edit the series "just this one" and "from now on"; end it after a number of times.

**Acceptance Scenarios**:

1. **AC-9.1** — **Given** an adult adding or editing a task, **When** they set it to repeat, **Then** they choose daily, weekly (on chosen days of the week), monthly (on a date, or on a weekday such as "the second Tuesday") or yearly, optionally every N days, weeks or months, and an end: never, on a date, or after a number of times.
2. **AC-9.2** — **Given** a repeating task, **When** it is saved, **Then** each occurrence is a task of its own with its own status and assignee, shown in the lists and the calendar as far ahead as the calendar can show (at least 60 days).
3. **AC-9.3** — **Given** a repeating task assigned to another adult, **When** that adult accepts one occurrence, **Then** they accept all its occurrences, now and later.
4. **AC-9.4** — **Given** a repeating task with rotation between chosen adults in a set order, **When** occurrences are created, **Then** each goes to the next adult in turn, waiting for their confirmation until they accept once, after which their turns start as Accepted.
5. **AC-9.5** — **Given** one occurrence, **When** an adult reassigns it, marks it done or cancels it, **Then** only that occurrence changes; the rotation order for the others stays.
6. **AC-9.6** — **Given** an adult editing an occurrence of a repeating task, **When** they save, **Then** Homi asks "Just this one" or "From now on": "just this one" changes only that occurrence; "from now on" changes it and every later occurrence that hasn't been edited on its own; past occurrences are never changed ([overview](../../docs/product/00-overview.md#rules-shared-by-every-domain)).
7. **AC-9.7** — **Given** an adult deleting an occurrence, **When** they confirm, **Then** Homi asks "Just this one" or "From now on" in the same way, and what is deleted can be restored.

---

### User Story 10 - Only the house's adults see its tasks and events (Priority: P1)

Tasks, events, comments and photos belong to one house and are seen and changed only by its active adults and admins.

**Why this priority**: House isolation is a constitution rule (III).

**Independent Test**: Automated isolation and role tests; on a preview link, House B's adult sees none of House A's tasks, events, comments or photos.

**Acceptance Scenarios**:

1. **AC-10.1** — **Given** any action or page in this spec, **When** someone who is not an active adult or admin of the house tries it, **Then** it is refused and nothing is shown or changed, checked by the app and by the database.
2. **AC-10.2** — **Given** any change in this spec, **When** it is saved, **Then** it is in the house's audit log (who, when, before and after).
3. **AC-10.3** — **Given** an adult removed from the house or leaving it, **When** it happens, **Then** their tasks that are Waiting or Accepted go back to the open pool with no assignee, they are taken out of every rotation, and their name stays on comments and past tasks as "former member" ([houses-and-members.md](../../docs/product/houses-and-members.md#managing-members)).
4. **AC-10.4** — **Given** production with the `tasks` release switch off, **When** anyone opens a tasks, calendar or events page, **Then** they see the not-found page, the menu shows neither Tasks nor Events, and "+" offers neither a task nor an event; on previews and locally the switch is on.

---

### Edge Cases

- **A kid profile is deleted** while "for whom" on tasks or a participant in events: the tasks and events stay; the kid is shown as "former member".
- **A member erases their account**: shown as "deleted member" on tasks, comments and events (spec 001, [privacy.md](../../docs/product/privacy.md#erasing-your-account)); their photos on tasks stay, their comments stay with "deleted member" as author.
- **The assignee of a waiting task is removed** before answering: the task goes back to Open (AC-10.3).
- **Two adults take the same open task at the same moment**: the first one wins; the second is told someone else just took it.
- **Two adults answer or change the same task at the same moment**: the later save wins unless it would act on a status that has already changed (for example accepting a task that was just reassigned), in which case they're told what changed and nothing is saved.
- **An appointment across midnight**: not allowed; the end time must be on the same day (AC-3.1). A multi-day stay is an event.
- **Times near midnight and the change to and from summer time**: dates and times follow the house time zone (Asia/Jerusalem).
- **A repeating task's day doesn't exist in a month** ("the 31st", "the fifth Tuesday"): that month has no occurrence. *(default assumed; confirm or change)*
- **A rotation member is removed**: the rotation continues with the others (AC-10.3); with no one left, new occurrences start Open.
- **Deleting a house** (spec 002): its tasks, events, comments and photos are hidden with it and come back with it.
- **Very many tasks**: a house with 500 tasks still opens Tasks and the calendar smoothly on a phone.
- **The `finance` switch is off but `tasks` is on**: tasks work; only "Did this cost anything?" is skipped (AC-8.5).

## Requirements *(mandatory)*

### Functional Requirements

**Tasks**

- **FR-001**: Adults MUST be able to create, edit, delete (with Undo) and restore tasks of two kinds: to-do (optional due date) and appointment (date, start time, optional end time, optional location), each with a title, optional description, optional assignee (one adult), optional "for whom" members (kids included) and who created it.
- **FR-002**: A task MUST have exactly one status: Open, Waiting for confirmation, Accepted, Done or Cancelled, and change status only as in [tasks.md](../../docs/product/tasks.md#statuses) and User Stories 1–2.
- **FR-003**: Adults MUST be able to take an open task ("I'll take it"), accept or decline a task assigned to them (with an optional reason), reassign, mark done (any adult, any task), undo done, and cancel.
- **FR-004**: Each adult MUST see the tasks waiting for their answer first in Tasks, with Accept and Decline, and their count in the menu.
- **FR-005**: Tasks MUST offer "My tasks", "Open pool", "All tasks" (filterable by assignee, for whom, status and type) and "Done" (Done and Cancelled, filterable).

**Calendar and events**

- **FR-006**: Tasks MUST include a calendar with week and month views showing appointments in their assignee's colour, to-dos on their due date, and events (timed at their time, all-day and multi-day as bars).
- **FR-007**: Adults MUST be able to create, edit, delete and restore events with a title, a time slot, all day or a range of days, a location, participants (members, kids included, and guests as plain names) and a note.
- **FR-008**: Tasks MUST be linkable to an event, shown inside it, and stay ordinary tasks.
- **FR-009**: An Events list MUST show upcoming events and past events.

**Comments, photos and money**

- **FR-010**: Adults MUST be able to comment on tasks, and the author to edit and delete their own comments.
- **FR-011**: Adults MUST be able to add up to 10 photos to a task or event, made smaller on the phone, and remove them.
- **FR-012**: When a task is marked done and the `finance` feature is on, Homi MUST ask "Did this cost anything?"; Yes opens the expense form prefilled (task title, Home maintenance, assignee as payer, today), and a saved expense MUST link to the task and back.

**Repeating tasks**

- **FR-013**: Adults MUST be able to make a task repeat (daily, weekly on chosen days, monthly on a date or nth weekday, yearly; every N; ending never, on a date or after N times), with optional rotation between chosen adults in a set order.
- **FR-014**: Each occurrence MUST be a task of its own; accepting one occurrence MUST accept all the series' occurrences for that adult; editing or deleting MUST ask "just this one" or "from now on", never changing past occurrences.

**Shared rules**

- **FR-015**: Only active adults and admins of a house MUST be able to read or change its tasks, events, comments and photos, enforced by the app and by the database.
- **FR-016**: Deleting tasks, events and photos MUST be soft deletes, restorable; every change MUST be in the house's audit log.
- **FR-017**: Removing a member MUST return their Waiting and Accepted tasks to the open pool and take them out of rotations.
- **FR-018**: Every new table MUST follow spec 001's household-table rules, and isolation tests MUST prove that no member can read or change another house's tasks, events, comments or photos.
- **FR-019**: All new screens MUST be in Hebrew and English, mobile-first, built from the shared components, inside the app frame of spec 006; dates and times follow the app's formats and the house time zone.
- **FR-020**: The feature MUST sit behind its own release switch (`tasks`, covering tasks, calendar and events): off in production until the product owner approves it, on locally and on previews.
- **FR-021**: "+" MUST offer "Task" and "Event" when the switch is on.
- **FR-022**: No phone notification, reminder or in-app notification list is part of this spec; they come with the notifications spec.

### Key Entities

- **Task**: a to-do or an appointment. Title, description, when (due date, or date with start and end time), location, assignee, who assigned it, status, decline reason, who created it, done by and when, linked event, linked expense, and the series it belongs to, if any.
- **For whom**: the members a task is for, kids included.
- **Repeating series**: the repeat rule, the end, the template the occurrences are made from, and the rotation order, if any; with who has accepted it.
- **Event**: title, date (time slot, all day or range of days), location, note.
- **Participant**: a member of the house or a guest name, on one event.
- **Comment**: text on a task, with its author and when it was written or edited.
- **Photo**: a picture on a task or an event, with who added it.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An adult adds a to-do from "+" in under 10 seconds on a phone, from tap to saved.
- **SC-002**: An adult sees every task waiting for their answer the next time they open Tasks, and answers one in one tap.
- **SC-003**: Every task in the test data is in exactly one of "Open pool", "Waiting for my answer" (for its assignee), "My tasks" (for its assignee) or "Done", matching its status.
- **SC-004**: For every repeating task in the test data, the occurrences fall on exactly the dates its rule gives, in the house time zone, with rotation assignees in order.
- **SC-005**: The isolation tests prove zero cross-house reads or changes for every action and every new table in this spec, photos included.
- **SC-006**: The role tests prove that 100% of the actions in this spec succeed for admins and adults of the house and are refused for everyone else.
- **SC-007**: 100% of the acceptance scenarios in this spec are covered by an automated test and a manual test step.
- **SC-008**: A household can run a full week of jobs and appointments in Homi without using the WhatsApp group or calendar placeholders to agree who does what.

## Out of Scope

- **Phone notifications, reminders and the in-app notification list**: "you were assigned a task", accepted or declined, task and event reminders, the 2-day open-pool alert, new comments. They come with the notifications spec ([notifications.md](../../docs/product/notifications.md#catalog)). Until then, "Waiting for my answer" (AC-2.2) shows what needs an answer.
- **The Today screen**: its own spec, with notifications.
- **Files such as PDFs** on tasks and events: later, with documents (milestone 3). Photos only here.
- **Renewal tasks from documents**: the documents spec.
- **Google Calendar sync**: phase 2.
- **Events in phase 2 or later**: packing lists, linked expenses with a total per event (an event's cost comes from tags, spec 003), confirming attendance, yearly events, events shared with another house.
- **Celebrations** when a task is done: milestone 3.
- **Kids signing in** to see their tasks: phase 2.

## Assumptions

- **Every member with a login is an adult or admin**, and both use tasks and events the same way; only adults can be assignees, since kids can't take or complete tasks ([houses-and-members.md](../../docs/product/houses-and-members.md#roles)).
- **Tasks, calendar and events share one release switch**, `tasks`, because events and the calendar make little sense apart; the menu shows Tasks and Events only when it's on.
- **The menu count of tasks waiting for my answer** (AC-2.2) stands in for the notification until the notifications spec. Default assumed; confirm or change.
- **Overdue** (AC-1.11), **sort order** (AC-4.2), **"Not done after all"** (AC-1.7), **only the author edits a comment** (AC-7.2), **10 photos** (AC-7.3), **the week starts on Sunday** (AC-5.1) and **a missing monthly day is skipped** are proposed here; the product docs don't say. Defaults assumed; confirm or change.
- **Cancelled tasks are listed in "Done"** with a "Cancelled" mark, since tasks.md lists Done as the history of finished tasks and has no other place for them.
- **"Did this cost anything?" suggests Home maintenance** for every task, as tasks.md says "usually"; a smarter suggestion is not in this spec.
- **Photos follow decision #57**: one private bucket, made smaller on the phone, served through the app's own address with the person's session.
- **Repeating tasks** are shown at least 60 days ahead (data-model.md: occurrences are created about 60 days ahead).
- **Tasks in the app frame** (spec 006, [ui-ux.md](../../docs/product/ui-ux.md)): Tasks (with the calendar) is listed after Today and before Money; Events with the house's items; "+" offers Task and Event.
- **Seeded test data** gains, for House A, open, waiting, accepted, done and cancelled tasks, appointments over the coming two weeks, a timed, an all-day and a multi-day event with a guest, a repeating task with rotation, and a task linked to an expense; House B stays empty for isolation tests.
- **Workflow**: tasks for this spec follow the per-task routine, or `/batch-tasks` when the product owner calls it (PR #113, if merged).
