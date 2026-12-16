# Feature Specification: Notifications and Today

**Feature Branch**: `claude/amazing-hypatia-yq2tzq` (spec pull request)

**Created**: 2026-12-16

**Status**: Approved (PR #126, 2026-12-16), with every "default assumed" point accepted

**Input**: User description: "Notifications (Phase 1, milestone 2), as described in docs/product/notifications.md: push notifications to the app installed on the home screen, every notification also kept in an in-app notification list, the catalog of what notifies whom for tasks, events, shopping and money (finance), the actions from a notification, never notifying people about their own actions, per-person on/off for each notification type, and quiet hours that delay non-urgent notifications without dropping them. The weekly digest (milestone 3) and documents' renewals (not built yet) are out of scope." Owner decisions 2026-12-16: (1) the Today screen is part of this spec, as the overview's milestone 2 groups them; (2) no notification counts as urgent: during quiet hours every notification waits; (3) the house's "notification defaults" are the default reminder times for new tasks and new events.

**Sources**: [notifications.md](../../docs/product/notifications.md), [ui-ux.md](../../docs/product/ui-ux.md#today-screen), [tasks.md](../../docs/product/tasks.md), [events.md](../../docs/product/events.md), [shopping.md](../../docs/product/shopping.md), [finance.md](../../docs/product/finance.md#recurring-expenses), [houses-and-members.md](../../docs/product/houses-and-members.md) (onboarding step 6, settings, removing a member), [privacy.md](../../docs/product/privacy.md), [00-overview.md](../../docs/product/00-overview.md), [architecture.md](../../docs/architecture/architecture.md#notifications-the-one-queue), [data-model.md](../../docs/architecture/data-model.md#notifications), [spec 003](../003-money/spec.md), [spec 005](../005-shopping/spec.md), [spec 006](../006-app-shell/spec.md), [spec 007](../007-tasks-events/spec.md), [constitution](../../.specify/memory/constitution.md).

## Overview

Tasks, events, shopping and money work in Homi now, but only for someone who opens the app at the right moment: a person learns they were asked to take a task only when they next look at Tasks, and "I'm going shopping" is a sign on a screen nobody is watching. This spec makes Homi tell people:

- **phone notifications** on the installed app (and in a computer's browser), with **actions** where the catalog has them (Accept, Decline, "I'll take it", Done, Paid);
- an **in-app notification list**, so nothing is lost if the phone missed one;
- the **catalog** of what notifies whom, for tasks, events, shopping and money;
- **reminders** on tasks and events, with the house's default reminder times;
- per-person **on/off for each type** and **quiet hours**, during which every notification waits;
- the **install and notifications step** in onboarding;
- the **Today screen**: what needs me, what's happening today, and what's coming up.

**Actors**

- **Adult**: an admin or adult member. Both receive and manage notifications the same way; in phase 1 every member with a login is one of them.
- **Kid** and **guest**: never notified (kids have no login; guests have no account).
- **Product owner**: approves the spec and the plan and tests the finished feature on a preview link and, for the phone-only parts, on real phones ([pre-production checks](../../docs/pre-production-checks.md)).

## Clarifications

### Session 2026-12-16

- Q: Is the Today screen in this spec? → A: Yes; the overview's milestone 2 lists "Notifications and the Today home screen" together. Spending against budget and upcoming renewals stay out until budgets and documents exist. (User Story 8)
- Q: Which notifications are urgent and come through quiet hours? → A: None. Every notification waits until quiet hours end, and nothing is dropped. (AC-5.4)
- Q: What are the house's "notification defaults"? → A: The default reminder for new tasks (1 day before) and for new events (the day before), set in House settings; each task or event can still change its own. (AC-4.5)

Everything marked *(default assumed; confirm or change)* is a proposed answer the product docs don't give.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Turning on notifications (Priority: P1)

A new adult joins the house on their iPhone. After setting their photo, Homi shows the "Install and notifications" step: how to add Homi to the home screen on iPhone, then a button to allow notifications. They follow it, open Homi from the home screen, tap "Allow notifications" and get a test notification. Their partner, on Android, allows notifications straight from the browser and installs later.

**Why this priority**: Without a device that allows notifications, nothing else in this spec reaches anyone.

**Independent Test**: On a preview link in a computer browser, go through the step, allow notifications, see the test notification; turn notifications off for this device in personal settings and on again; skip the step and see it on the setup checklist. Installing on a real iPhone and Android phone is a pre-production check.

**Acceptance Scenarios**:

1. **AC-1.1** — **Given** someone who created a house or joined one, **When** they finish the earlier steps, **Then** the guided steps end with "Install and notifications": short instructions for iPhone and for Android, then "Allow notifications"; it can be skipped like every other step ([houses-and-members.md](../../docs/product/houses-and-members.md#onboarding)).
2. **AC-1.2** — **Given** an iPhone that hasn't added Homi to the home screen, **When** the step or personal settings is shown, **Then** it explains that iPhone sends notifications only from the home-screen app and shows how to add it, instead of an "Allow" button that can't work.
3. **AC-1.3** — **Given** a device that can receive notifications, **When** the person taps "Allow notifications" and the phone or browser allows it, **Then** this device is registered for them and a test notification arrives ("Notifications are on"); the step is done.
4. **AC-1.4** — **Given** the phone or browser refused, or was set to refuse earlier, **When** the step or personal settings is shown, **Then** it says notifications are blocked on this device and how to allow them again in the phone's or browser's settings.
5. **AC-1.5** — **Given** a person who skipped the step, **When** they open Today, **Then** the setup checklist shows "Install and notifications" until at least one of their devices has notifications on (houses-and-members.md: "until done").
6. **AC-1.6** — **Given** personal settings, **When** a person opens Notifications, **Then** they see whether this device gets notifications, can turn it on or off for this device, can send a test notification, and see how many of their devices get them. *(the device count: default assumed; confirm or change)*
7. **AC-1.7** — **Given** a person with several devices that allow notifications, **When** they are notified, **Then** every one of those devices gets it; a device that no longer accepts notifications (uninstalled, permission withdrawn) is dropped without anyone having to do anything.

---

### User Story 2 - The notification list (Priority: P1)

An adult's phone was off during a flight. When they open Homi, the bell in the top bar shows 3. They open it and see "Dana asked you to take: Fix the sink", "New comment on: Book the hotel" and "Bill waiting: Electricity", newest first, and tap the first to answer.

**Why this priority**: notifications.md promises nothing is lost if the phone missed it; the list is also how a person without phone notifications sees them at all.

**Independent Test**: On a preview link, as House A's first adult, cause three notifications for the second adult (assign a task, comment on their task, go shopping). As the second adult, see the count, open the list, open one, mark all as read.

**Acceptance Scenarios**:

1. **AC-2.1** — **Given** a member, **When** any notification in this spec is created for them, **Then** it is kept in their notification list, whether or not a phone notification was sent, and whatever their phone settings are.
2. **AC-2.2** — **Given** the app frame (spec 006), **When** a member has unread notifications, **Then** a bell in the top bar on phones and in the sidebar on computers shows how many (up to "9+"); with none, the bell has no number.
3. **AC-2.3** — **Given** the notification list, **When** it opens, **Then** it shows the member's notifications newest first, each with its text, when it happened and whether it's read; unread ones are marked.
4. **AC-2.4** — **Given** a notification in the list, **When** the member taps it, **Then** it is marked read and the thing it is about opens (the task, the event, the shopping list, the bills waiting on Today).
5. **AC-2.5** — **Given** the list, **When** the member taps "Mark all as read", **Then** every notification is read and the count is gone.
6. **AC-2.6** — **Given** a phone notification the member tapped, **When** Homi opens, **Then** the same notification in the list is read.
7. **AC-2.7** — **Given** a notification about something that has since changed (the task was answered, reassigned or deleted; the bill was paid; the trip ended), **When** it is shown in the list, **Then** it opens the thing as it is now, and its actions (User Story 3) are offered only if they still apply.
8. **AC-2.8** — **Given** notifications older than 90 days, **When** the list is shown, **Then** they are no longer in it. *(90 days: default assumed; confirm or change)*

---

### User Story 3 - What notifies whom (Priority: P1)

An adult assigns "Take Noam to the dentist" to their partner. The partner's phone shows "Dana asked you to take: Take Noam to the dentist" with Accept and Decline. They tap Accept without opening Homi, and Dana gets "Yossi accepted: Take Noam to the dentist".

**Why this priority**: This is the catalog in notifications.md: the reason for the feature.

**Independent Test**: On a preview link with two adults on two browsers, cause each event in the catalog and check who receives what, that the person who did it gets nothing, and that each action works from the notification and from the list.

**Acceptance Scenarios**:

1. **AC-3.1** — **Given** an adult assigns a task to another adult (when adding, editing or reassigning it), **When** it is saved, **Then** the assignee gets "<name> asked you to take: <title>" with **Accept** and **Decline**. For a repeating task, they get it once for the series until they accept it, not for each occurrence ([tasks.md](../../docs/product/tasks.md#repeating-tasks)).
2. **AC-3.2** — **Given** an assignee accepts or declines a task, **When** it is saved, **Then** whoever assigned it gets "<name> accepted: <title>" or "<name> declined: <title>" with the reason, if one was given, and **Open**.
3. **AC-3.3** — **Given** a task with no assignee, not Done or Cancelled, due within the next 2 days (an appointment's date or a to-do's due date), **When** it reaches that point, **Then** every adult gets "Nobody has taken: <title> (due <when>)" with **I'll take it**, once per task; a task taken, assigned or cancelled before then sends nothing.
4. **AC-3.4** — **Given** a new comment on a task, **When** it is saved, **Then** the task's assignee and the person who created it get "<name> commented on: <title>" with the start of the comment and **Open**.
5. **AC-3.5** — **Given** an adult taps "I'm going shopping", **When** it is saved, **Then** every other adult gets "<name> is going shopping (<list>)" with **Open list** ([shopping.md](../../docs/product/shopping.md#the-cycle-of-a-recurring-list)).
6. **AC-3.6** — **Given** a recurring bill reaches its payment date and waits for "Paid" or its real amount (spec 003), **When** it starts waiting, **Then** every adult gets "Bill waiting: <name>, <amount or "enter the amount">"; a fixed bill has **Paid**, a variable one **Enter amount**, which opens it. *(all adults: default assumed in notifications.md; confirm or change)*
7. **AC-3.7** — **Given** any action in this spec's catalog, **When** a person causes it, **Then** they get no notification about it (assigning themself, their own comment, their own trip).
8. **AC-3.8** — **Given** a notification with an action (Accept, Decline, I'll take it, Done, Paid), **When** the person uses it from the phone notification or from the list, **Then** it does exactly what the same button does in the app, by the same rules; if it no longer applies (the task was already taken, the bill already paid), nothing changes and Homi says what happened instead. Decline from the phone notification has no reason; a reason can be added by declining in the app.
9. **AC-3.9** — **Given** a phone or browser that doesn't show action buttons on notifications, **When** the person taps the notification, **Then** Homi opens the thing with the same action ready at hand.
10. **AC-3.10** — **Given** any notification, **When** it is written, **Then** it is in the recipient's language (Hebrew or English), with dates and times in the house time zone and the app's formats.
11. **AC-3.11** — **Given** a kid or a guest, **When** anything in the catalog happens, **Then** they are never notified, and adults are notified only about their own house.

---

### User Story 4 - Reminders (Priority: P1)

An adult has "Dentist for Noam" on Tuesday at 16:00. On Monday at 16:00 their phone shows "Tomorrow 16:00: Dentist for Noam" with **Open**. The day before the hotel vacation, both adults who are going get "Tomorrow: Hotel vacation".

**Why this priority**: tasks.md: "every household job has a clear owner, a status and a reminder." Spec 007 left the reminder field for this spec.

**Independent Test**: On a preview link, add an appointment starting in a few minutes with a reminder "at the time" and see it arrive; check that new tasks and events start with the house's defaults, that existing ones got them, and that changing the house default doesn't change existing ones.

**Acceptance Scenarios**:

1. **AC-4.1** — **Given** an adult adding or editing a task with a date (an appointment, or a to-do with a due date), **When** they choose its reminder, **Then** it is one of: none, at the time, 1 hour before (appointments only), 1 day before, 2 days before, 1 week before; a new task starts with the house's default. *(the list of choices: default assumed; confirm or change)*
2. **AC-4.2** — **Given** a task's reminder comes, **When** the task is not Done or Cancelled, **Then** its assignee gets "<when>: <title>" with **Open**, and **Done** for a to-do; a task with no assignee sends no reminder (the open-pool alert, AC-3.3, covers it).
3. **AC-4.3** — **Given** an adult adding or editing an event, **When** they choose its reminder, **Then** it is one of: none, at the time, 1 hour before (timed events only), the day before, 2 days before, 1 week before, starting from the house's default; when it comes, every adult participant gets "<when>: <title>" with **Open** ([events.md](../../docs/product/events.md#event-fields)).
4. **AC-4.4** — **Given** a to-do with a due date or an all-day or multi-day event, which have no time, **When** its reminder is "at the time" or a number of days before, **Then** it is sent at 09:00 house time on that day. *(09:00: default assumed; confirm or change)*
5. **AC-4.5** — **Given** House settings, **When** an adult opens "Notification defaults", **Then** they can set the default reminder for new tasks (starting at 1 day before) and for new events (starting at the day before); a change applies to tasks and events created afterwards, not to existing ones.
6. **AC-4.6** — **Given** the tasks and events that exist when this feature arrives, **When** it is released, **Then** each gets a reminder of 1 day before (tasks with a date) or the day before (events), as spec 007 promised; a reminder whose time has already passed is not sent.
7. **AC-4.7** — **Given** a task's or event's date, time or reminder changes, **When** it is saved, **Then** the reminder follows the new time; a reminder is sent at most once per task or event per date, and a change after it was sent to a later date sends it again for the new date.
8. **AC-4.8** — **Given** a repeating task, **When** occurrences are created, **Then** each has the series' reminder and its own assignee gets it.

---

### User Story 5 - Choosing what to get, and quiet hours (Priority: P2)

An adult doesn't want a phone notification every time someone goes shopping, so they turn that type off. They also set quiet hours every night from 22:00 to 07:00, and on Shabbat from Friday 17:00 to Saturday 20:00. A bill that starts waiting at 23:00 reaches their phone at 07:00.

**Why this priority**: notifications.md requires both; without them people turn notifications off entirely. The catalog works without them.

**Independent Test**: On a preview link, turn one type off and cause it: it's in the list but not on the device. Set quiet hours that cover now, cause a notification: it's in the list at once and arrives on the device when quiet hours end.

**Acceptance Scenarios**:

1. **AC-5.1** — **Given** personal settings, **When** a person opens Notifications, **Then** they see each type of the catalog with an on/off switch, all on to start with.
2. **AC-5.2** — **Given** a type turned off, **When** something of that type happens, **Then** no phone notification is sent, but it is still in the person's notification list (AC-2.1). *(still in the list: default assumed; confirm or change)*
3. **AC-5.3** — **Given** personal settings, **When** a person sets quiet hours, **Then** they can add one or more quiet periods, each from a day and time to a day and time, repeating every week, or "every day" from a time to a time (which may cross midnight), and remove them. *(the shape of a period: default assumed; confirm or change)*
4. **AC-5.4** — **Given** a notification due while the person is in a quiet period, **When** it is created, **Then** it is in the list at once and its phone notification is sent when the quiet period ends; no type is exempt (product owner, 2026-12-16).
5. **AC-5.5** — **Given** more than 3 notifications waiting for a quiet period to end, **When** it ends, **Then** the person gets one phone notification, "<n> new notifications in Homi", which opens the list. *(bundling over 3: default assumed; confirm or change)*
6. **AC-5.6** — **Given** a notification waiting for quiet hours, **When** before they end it no longer applies (the task was answered, reassigned, cancelled or deleted; the bill was paid; the trip ended), **Then** no phone notification is sent for it; it stays in the list (AC-2.7).
7. **AC-5.7** — **Given** quiet periods, **When** they are compared with now, **Then** they are in the house time zone.

---

### User Story 6 - Removing a member, erasing an account (Priority: P1)

An adult leaves the house. They stop getting the house's notifications at once, and the notifications waiting for them are dropped.

**Why this priority**: House isolation and the privacy promises are constitution rules.

**Independent Test**: Automated tests; on a preview link, remove the second adult and cause a notification that would have reached them: they get nothing.

**Acceptance Scenarios**:

1. **AC-6.1** — **Given** a member removed from the house or leaving it, **When** it happens, **Then** they get no more of its notifications, notifications not yet sent to them are dropped, and they no longer see the house's notification list.
2. **AC-6.2** — **Given** a person erasing their account, **When** it happens, **Then** their devices, their notification list, preferences and quiet hours are removed for good, as for the rest of their personal data ([privacy.md](../../docs/product/privacy.md#erasing-your-account)); notifications about them that others received show "deleted member".
3. **AC-6.3** — **Given** signing out on a device, **When** it happens, **Then** that device stops getting notifications until the person turns them on again there.

---

### User Story 7 - Only the person and their house (Priority: P1)

A person's notifications, devices, preferences and quiet hours are theirs alone; notifications are only about their own house.

**Why this priority**: House isolation is a constitution rule (III).

**Independent Test**: Automated isolation and role tests; on a preview link, House B's adult sees nothing of House A's in their list and gets nothing from House A's activity.

**Acceptance Scenarios**:

1. **AC-7.1** — **Given** any notification, device, preference or quiet period, **When** someone other than its owner tries to read or change it, another member of the same house included, **Then** it is refused, checked by the app and by the database.
2. **AC-7.2** — **Given** a phone notification, **When** it is sent, **Then** it holds only what its text needs (the item's title, names, an amount), nothing else of the house, and only a signed-in member of the house can open what it links to.
3. **AC-7.3** — **Given** any change in this spec, **When** it is saved, **Then** it is in the house's audit log where it touches house data (reminders, house defaults), and the person's own settings changes are audited for them. *(auditing personal notification settings: default assumed; confirm or change)*
4. **AC-7.4** — **Given** production with the `notifications` release switch off, **When** anyone uses Homi, **Then** no phone notifications are sent, there is no bell, no Notifications in personal settings, no notification defaults in House settings, no reminder fields and no install step; on previews and locally the switch is on.

---

### User Story 8 - Today (Priority: P2)

An adult opens Homi in the morning. Today shows: one task waiting for their answer, with Accept and Decline; the dentist at 16:00 and two to-dos due today; "Nobody has taken: Pack the car (tomorrow)"; the hotel vacation starting in two days; the Supermarket list with 12 items; and a bill waiting.

**Why this priority**: The overview groups Today with notifications in milestone 2; it's the screen a notification's "Open Today" leads to. The parts of the app already work without it.

**Independent Test**: On a preview link with House A's seeded data, open Today as each adult and check each section against the seeded tasks, events, shopping list and bills; empty a section and see it hidden.

**Acceptance Scenarios**:

1. **AC-8.1** — **Given** an adult with tasks waiting for their answer, **When** they open Today, **Then** "Waiting for my answer" is first, with Accept and Decline on each, as in Tasks (spec 007, AC-2.2).
2. **AC-8.2** — **Given** Today, **When** it is shown, **Then** "Today" lists today's appointments and timed events in time order, today's all-day and multi-day events, and to-dos due today that aren't Done or Cancelled, each opening its task or event; the adult's own overdue to-dos are listed with them, marked "Overdue". *(own overdue to-dos: default assumed; confirm or change)*
3. **AC-8.3** — **Given** Today, **When** it is shown, **Then** "Coming up" lists events starting in the next 3 days after today ([events.md](../../docs/product/events.md#on-the-calendar)). *(3 days: default assumed; confirm or change)*
4. **AC-8.4** — **Given** open-pool tasks due within 2 days, **When** Today is shown, **Then** they are listed with "I'll take it", as in the open pool.
5. **AC-8.5** — **Given** the house's current shopping lists, **When** Today is shown, **Then** each list with items shows its name and how many items are on it, opening the list; "<name> is going shopping" stays as spec 005 built it.
6. **AC-8.6** — **Given** bills waiting and bills that need a new payer (spec 003), **When** Today is shown, **Then** they stay as spec 003 built them; the setup checklist stays until setup is complete.
7. **AC-8.7** — **Given** a section with nothing in it, **When** Today is shown, **Then** it is hidden; with every section empty, Today says there's nothing needing attention today.
8. **AC-8.8** — **Given** Today on a phone and on a computer, **When** it is shown, **Then** the sections are in the order of this story (waiting, today, open pool, coming up, shopping, money, setup), in one column on phones and two from 1024 px (spec 006). *(the order: default assumed; confirm or change)*
9. **AC-8.9** — **Given** a feature's release switch is off (`tasks`, `shopping`, `finance`), **When** Today is shown, **Then** its sections are not shown. Today's sections from this story follow those switches, not the `notifications` switch.

---

### Edge Cases

- **A task is reassigned while the first assignee's "asked you to take" waits for quiet hours**: that notification is not sent (AC-5.6); the new assignee gets their own.
- **A person accepts from a phone notification after someone else just took the task**: nothing changes, and Homi says who has it (AC-3.8).
- **The same person is the assignee and the creator of a commented task**: they get one notification, not two; none if they wrote the comment.
- **Two adults are asked one after another for the same repeating series (rotation)**: each gets the series request once until they accept (AC-3.1).
- **A reminder for a task whose assignee changes after it was scheduled**: it goes to whoever is the assignee when it's sent.
- **An event with no adult participants** (only kids or guests): its reminder notifies nobody. *(default assumed; confirm or change)*
- **Quiet hours that cover all week**: notifications are only in the list until the person changes them; nothing is dropped.
- **Summer time changes**: reminders and quiet hours follow the house's clock (Asia/Jerusalem).
- **A device's notification permission is withdrawn in the phone's settings**: Homi drops the device the next time sending fails, and personal settings shows notifications as blocked on that device (AC-1.4).
- **Many notifications at once** (a series of 20 occurrences reassigned): the person gets notifications per AC-3.1's once-per-series rule; Homi doesn't send a burst of identical notifications.
- **A notification about a deleted task, event or comment**: it stays in the list; opening it shows that the item was deleted.
- **A house is deleted** (spec 002): its members get no more notifications from it; the lists come back with the house.
- **The `tasks` or `shopping` or `finance` switch is off but `notifications` is on**: that feature's notifications don't exist, and its types aren't shown in personal settings.

## Requirements *(mandatory)*

### Functional Requirements

**Devices and the list**

- **FR-001**: A person MUST be able to turn on phone notifications for the device they're using, from the "Install and notifications" step and from personal settings, with instructions for iPhone (installed app only) and Android, and to turn them off for that device.
- **FR-002**: Every notification MUST be kept in the recipient's in-app list, with an unread count in the app frame, opening the thing it's about, and "Mark all as read"; notifications older than 90 days leave the list.
- **FR-003**: Each notification MUST reach every device of the recipient that allows notifications; devices that no longer accept them MUST be dropped automatically.

**The catalog**

- **FR-004**: Homi MUST notify as in [notifications.md](../../docs/product/notifications.md#catalog) for: a task assigned (assignee, with Accept and Decline; once per repeating series until accepted), accepted or declined (whoever assigned it), task reminders (assignee), unassigned tasks due within 2 days (all adults, with "I'll take it", once per task), new comments (assignee and creator), event reminders (adult participants), "I'm going shopping" (other adults), and recurring bills waiting (all adults, with Paid or Enter amount).
- **FR-005**: Nobody MUST be notified about their own action.
- **FR-006**: Actions from a notification MUST follow the same rules as the same action in the app, and do nothing, with an explanation, when they no longer apply.
- **FR-007**: Notifications MUST be written in the recipient's language, with the house time zone and the app's formats.

**Reminders**

- **FR-008**: Tasks with a date and events MUST have a reminder (none, at the time, 1 hour before for timed items, 1 day / the day before, 2 days before, 1 week before), starting from the house's default; existing ones get 1 day before or the day before when the feature is released.
- **FR-009**: House settings MUST let adults set the default reminder for new tasks and for new events.

**Preferences and quiet hours**

- **FR-010**: Each person MUST be able to turn each notification type on or off; a type turned off sends no phone notification but stays in the list.
- **FR-011**: Each person MUST be able to set weekly quiet periods; every notification due in one waits until it ends, notifications no longer relevant by then are not sent, and more than 3 waiting become one summary.

**Today**

- **FR-012**: Today MUST show, for each adult: tasks waiting for their answer; today's appointments, events and to-dos due (and their own overdue to-dos); open-pool tasks due within 2 days; events in the next 3 days; the current shopping lists with their item counts; and the parts specs 002, 003 and 005 already put there. Empty sections are hidden.

**Shared rules**

- **FR-013**: A person's notifications, devices, preferences and quiet hours MUST be readable and changeable only by that person, and notifications only about their own house, enforced by the app and by the database.
- **FR-014**: Removing a member MUST stop their notifications from that house and drop the ones not yet sent; erasing an account MUST remove the person's notification data for good, through the erasure path.
- **FR-015**: Every new table MUST follow spec 001's rules for its kind (house tables: `house_id`, row level security, audit, soft delete; personal tables: owned by the person), and isolation tests MUST prove no one reads or changes another person's notification data or another house's notifications.
- **FR-016**: Sending MUST never lose a notification, send one for a change that didn't save, or send the same notification twice to the same device.
- **FR-017**: All new screens and every notification text MUST be in Hebrew and English, mobile-first, built from the shared components, inside the app frame of spec 006.
- **FR-018**: The feature MUST sit behind its own release switch (`notifications`): off in production until the product owner approves it, on locally and on previews. Today's new sections follow the switches of the features they show.
- **FR-019**: privacy.md MUST say what a phone notification carries and that it passes through the phone maker's push service (Apple's or Google's) on its way to the device.
- **FR-020**: Free tiers only: sending notifications MUST NOT need a paid service.

### Key Entities

- **Device**: one phone or browser of a person that allows notifications, with a label ("iPhone", "Chrome on Windows") and when it was last used.
- **Notification**: one message for one person about one thing in their house: its type, text, link, the action it offers, when it was created, when it may be sent (after quiet hours), when it was sent, and when it was read.
- **Preference**: whether a person wants phone notifications of one type.
- **Quiet period**: a weekly time span of one person's, from a day and time to a day and time, or every day.
- **Reminder**: on a task with a date or an event: how long before it to remind, and whether it was sent for the current date.
- **House notification defaults**: the default reminder for new tasks and for new events.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A notification caused by someone's action reaches the other person's device within 1 minute, 9 times out of 10, outside their quiet hours.
- **SC-002**: A reminder arrives within 5 minutes of its time, outside quiet hours.
- **SC-003**: Over the automated tests, every event in the catalog reaches exactly the people the catalog names, and never the person who caused it.
- **SC-004**: No notification is lost: everything created is in the recipient's list, and every phone notification is sent once, or not at all when the person turned its type off or it stopped applying during quiet hours.
- **SC-005**: An adult accepts or declines a task from the notification in one tap, without opening the app, where the phone offers action buttons.
- **SC-006**: A new member turns on notifications during onboarding in under 2 minutes on iPhone and Android, with the instructions shown.
- **SC-007**: The isolation tests prove zero cross-person and cross-house reads or changes for every new table and action in this spec.
- **SC-008**: 100% of the acceptance scenarios in this spec are covered by an automated test and a manual test step (real-phone checks in the pre-production list).
- **SC-009**: A household runs a week without asking "did you see my message?" in WhatsApp about anything Homi tracks.

## Out of Scope

- **Weekly digest**: milestone 3 ([notifications.md](../../docs/product/notifications.md#weekly-digest)).
- **Budget at 80% or 100%**: budgets come with the finance dashboard (milestone 3); its notification comes with them.
- **Document about to expire** and **upcoming renewals** on Today: the documents spec.
- **This month's spending against budget** on Today: with budgets.
- **Email or SMS notifications**: not planned.
- **Notifications for kids**: kids don't sign in in phase 1.
- **Notifications about events other than reminders** (a new event, a change to an event, being added as a participant): not in the catalog.
- **Comments on events**: events have no comments (spec 007).
- **Celebrations** on Today: milestone 3.

## Assumptions

- **Each notification type maps to one catalog row**, and personal settings lists the rows that exist while their feature is on: assigned, accepted or declined, task reminder, open pool due soon, new comment, event reminder, going shopping, bill waiting.
- **"Whoever assigned it"** (AC-3.2) is the adult who last assigned the task to its current assignee, as spec 007 records it.
- **The open-pool alert** (AC-3.3) goes once per task, including to the adult who created it, since creating an unassigned task isn't the same as being reminded it's still unassigned.
- **The install step** comes last in the guided steps and replaces nothing; people who joined before this feature see it on the setup checklist.
- **A device is per browser**: the same phone with the home-screen app and a browser tab is two devices if both allow notifications.
- **Reminder choices** (AC-4.1, AC-4.3), **09:00 for undated reminders** (AC-4.4), **90 days in the list** (AC-2.8), **a type off still in the list** (AC-5.2), **the shape of quiet periods** (AC-5.3), **bundling over 3** (AC-5.5), **Today's order and "Coming up" of 3 days** (AC-8.3, AC-8.8), **own overdue to-dos on Today** (AC-8.2), the device count in settings (AC-1.6), auditing personal settings (AC-7.3), and **event reminders to nobody without adult participants** are proposed here; the product docs don't say. Defaults assumed; confirm or change.
- **The architecture** already chose one queue for notifications, which is also the in-app list (decision #7, architecture.md), and sending with the Web Push standard; the plan works out the rest. Push on iPhone needs the app installed to the home screen (houses-and-members.md, onboarding step 6).
- **Real-phone checks** (installing, allowing notifications on iPhone and Android, action buttons, the lock screen, coming back after the screen was locked) go in [pre-production checks](../../docs/pre-production-checks.md), as CLAUDE.md says; laptop checks cover the same features in a desktop browser.
- **Release switches**: `notifications` is new; the catalog's tasks, shopping and money types also need their own feature's switch on.
- **Product documents** updated with this spec: notifications.md (reminder choices, quiet periods, bundling, the list), tasks.md and events.md (the reminder field), houses-and-members.md (what "notification defaults" are), ui-ux.md (Today's sections and order), privacy.md (FR-019), each with a change-log line.
- **Seeded test data** gains, for House A, notifications of each type for both adults, read and unread, a quiet period for the second adult, and tasks and events with reminders over the coming week; House B stays empty for isolation tests.
- **Workflow**: tasks for this spec follow the per-task routine, or `/batch-tasks` when the product owner calls it.
