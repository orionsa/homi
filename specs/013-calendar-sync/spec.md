# Feature Specification: Google Calendar sync

**Feature Branch**: `013-calendar-sync/spec`

**Created**: 2026-12-26

**Status**: Approved by the product owner on 2026-12-26, with every "default assumed" point accepted

**Input**: User description: "Google Calendar sync (phase 2, item 2)." Product owner's decisions on 2026-12-26: appointments and household events; in a separate "Homi" calendar; an appointment from someone else only after it's accepted; one way, Homi stays in charge.

**Sources**: [00-overview.md](../../docs/product/00-overview.md#phases) (phases), [tasks.md](../../docs/product/tasks.md#phase-2) (appointments, statuses, repeating tasks, the sync itself), [events.md](../../docs/product/events.md) (events, participants), [houses-and-members.md](../../docs/product/houses-and-members.md) (roles, leaving, deleting a house), [privacy.md](../../docs/product/privacy.md) (what Google receives, erasure), [notifications.md](../../docs/product/notifications.md) (catalog, preferences), [spec 007](../007-tasks-events/spec.md), [spec 011](../011-sheets-export/spec.md) (connecting a Google account), [constitution](../../.specify/memory/constitution.md).

## Overview

An adult's day is often in Google Calendar: work meetings, and the calendar on the phone's home screen. Homi's appointments and events aren't there, so people have to look in two places. This spec puts them there:

- An adult **connects Google Calendar once**. Homi makes a separate calendar called **"Homi"** in their Google account.
- The appointments they own and the household events they take part in **appear in it**, and follow every change made in Homi.
- It goes **one way**. Homi is where things are changed; Google Calendar shows them.

**Actors**

- **Adult**: an admin or adult member. Any adult may connect their own Google Calendar.
- **Kid**: no login; nothing here. An event a kid takes part in reaches the calendars of its adult participants only.
- **Product owner**: approves the spec and the plan and tests the finished feature on a preview link.

## Clarifications

### Session 2026-12-26

- Q: What goes into Google Calendar? → A: Appointments, and household events the adult takes part in. Not to-dos.
- Q: Which calendar? → A: A separate "Homi" calendar that Homi creates.
- Q: When does an appointment assigned by someone else appear? → A: Only after the assignee accepts it. One they assign to themselves appears at once.
- Q: What about changes made in Google Calendar? → A: Homi stays in charge. They don't reach Homi, and the next change in Homi overwrites them.

Everything marked *(default assumed; confirm or change)* is a proposed answer the product docs don't give.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Connect, and see what's coming (Priority: P1)

Dana opens Profile → "Google Calendar". Homi explains in a sentence what will happen: a new "Homi" calendar in her Google account with her appointments and the house's events she takes part in, and that Homi can't see her other calendars. She taps "Connect Google Calendar", agrees on Google's screen and comes back to Homi. A moment later her Google Calendar has a "Homi" calendar with Tuesday's dentist and the vacation in August.

**Why this priority**: It's the smallest piece with value: everything already planned shows up beside the rest of her day.

**Independent Test**: On a preview link, as an adult with an accepted appointment and an event, connect a Google account and open Google Calendar: both are in a calendar called "Homi", at the right times.

**Acceptance Scenarios**:

1. **AC-1.1** — **Given** an adult in Profile, **When** they open "Google Calendar", **Then** they see what will appear (their appointments and the events they take part in), where (a new "Homi" calendar in their own Google account), that Homi can't see their other calendars, and that changes are made in Homi, with "Connect Google Calendar". *(in Profile, because it's personal: default assumed; confirm or change)*
2. **AC-1.2** — **Given** an adult who isn't connected, **When** they tap "Connect Google Calendar" and agree on Google's screen, **Then** they're back on the same screen, it says which Google account is connected, and one calendar named "Homi" has been made in that account.
3. **AC-1.3** — **Given** an adult on Google's screen, **When** they cancel or refuse, **Then** they're back on the screen with "Not connected", nothing is saved, and they can try again.
4. **AC-1.4** — **Given** an adult who has just connected, **When** the first sync finishes, **Then** the "Homi" calendar holds everything of theirs from today on: each accepted appointment assigned to them, and each event they take part in, including one that started earlier and is still going on. Earlier ones aren't added. *(from today on: default assumed; confirm or change)*
5. **AC-1.5** — **Given** a first sync in progress, **When** it takes more than a moment, **Then** the screen says it's working and the adult can leave; Homi still finishes it.
6. **AC-1.6** — **Given** a connected adult, **When** they open the screen, **Then** it shows the Google account, when the calendar was last updated, and whether that worked.

---

### User Story 2 - What an entry looks like (Priority: P1)

Dana taps the dentist in Google Calendar. She sees the title, the time, the clinic's address, and a link that opens the appointment in Homi. The vacation is a bar across its days.

**Why this priority**: A wrong time or day in a calendar is worse than none.

**Independent Test**: Compare one appointment with an end time, one without, one timed event, one all-day event and one of several days, between Homi and Google Calendar.

**Acceptance Scenarios**:

1. **AC-2.1** — **Given** an appointment or event in the "Homi" calendar, **When** it's opened, **Then** it shows Homi's title, date and time, its location if it has one, and a link that opens it in Homi. It holds nothing else: no description or note, comments, photos, guests or other members' names. *(only these fields, so little of the house's data leaves Homi: default assumed; confirm or change)*
2. **AC-2.2** — **Given** an appointment with a start and end time, **When** it's synced, **Then** the entry has the same start and end, in the house's time zone, also across a clock change.
3. **AC-2.3** — **Given** an appointment with no end time, **When** it's synced, **Then** the entry lasts 1 hour, and Homi's appointment still has no end time. *(1 hour: default assumed; confirm or change)*
4. **AC-2.4** — **Given** an all-day event or one of several days, **When** it's synced, **Then** it's an all-day entry covering exactly those days, first and last included.
5. **AC-2.5** — **Given** any entry Homi makes, **When** it's created, **Then** it has no Google reminder and invites nobody: Homi's own reminders already cover it. *(default assumed; confirm or change)*
6. **AC-2.6** — **Given** someone who opens an entry's link and isn't a member of that house, **When** the page loads, **Then** they get sign-in or "not found", as with any Homi link.

---

### User Story 3 - It follows Homi (Priority: P1)

The dentist moves to Wednesday, and Yossi changes it in Homi. Dana's Google Calendar shows Wednesday within a minute. When Yossi takes the appointment over, it leaves Dana's calendar and, once he accepts, appears in his.

**Why this priority**: A calendar that isn't kept right can't be trusted, and people stop using it.

**Independent Test**: With two connected adults, move, reassign, accept, cancel and restore an appointment, and change an event's participants; watch both Google Calendars.

**Acceptance Scenarios**:

1. **AC-3.1** — **Given** a connected adult, **When** they assign an appointment to themselves, take one from the open pool, or accept one, **Then** it appears in their "Homi" calendar.
2. **AC-3.2** — **Given** an appointment assigned to a connected adult by someone else, **When** they haven't answered yet or they decline, **Then** it isn't in their "Homi" calendar.
3. **AC-3.3** — **Given** a synced appointment or event, **When** anyone changes its title, date, time or location in Homi, **Then** the same entry shows the change; no second entry is made.
4. **AC-3.4** — **Given** a synced appointment, **When** it's reassigned, returned to the open pool, cancelled, deleted, or turned into a to-do, **Then** it leaves the earlier assignee's "Homi" calendar.
5. **AC-3.5** — **Given** a synced appointment, **When** it's marked done, **Then** its entry stays, as a record of the day. *(default assumed; confirm or change)*
6. **AC-3.6** — **Given** an event, **When** a connected adult is added to it, **Then** it appears in their calendar; **When** they're taken off it or it's deleted, **Then** it leaves.
7. **AC-3.7** — **Given** a repeating appointment, **When** it's synced, **Then** each occurrence the adult owns is its own entry, as far ahead as Homi has created occurrences (about 60 days), and new ones are added as Homi creates them. With rotation, each adult gets only their own turns.
8. **AC-3.8** — **Given** a repeating appointment, **When** it's changed for "just this one" or "from now on", **Then** exactly the occurrences that changed in Homi change in Google Calendar.
9. **AC-3.9** — **Given** a change undone in Homi (Undo after a delete, or restored from "Deleted"), **When** the appointment is the adult's again, **Then** its entry is back, once.

---

### User Story 4 - Homi stays in charge (Priority: P2)

Dana drags the dentist to another hour in Google Calendar by mistake. Homi's appointment doesn't move, and neither does anyone else's calendar.

**Why this priority**: It keeps one place where the house's plans are changed, so nobody moves a shared plan by accident.

**Independent Test**: Move one entry and delete another in Google Calendar; check Homi; then change both in Homi and look at Google Calendar again.

**Acceptance Scenarios**:

1. **AC-4.1** — **Given** a synced entry, **When** it's changed or deleted in Google Calendar, **Then** nothing changes in Homi or in anyone else's calendar.
2. **AC-4.2** — **Given** an entry changed in Google Calendar, **When** that appointment or event next changes in Homi, **Then** the entry's title, time and location are Homi's again.
3. **AC-4.3** — **Given** an entry deleted in Google Calendar, **When** that appointment or event next changes in Homi, **Then** the entry is back.
4. **AC-4.4** — **Given** the adult's own entry added to the "Homi" calendar, **When** Homi syncs, **Then** that entry is left as it is.

---

### User Story 5 - When syncing stops working (Priority: P2)

Dana removes Homi's access in her Google account, or deletes the "Homi" calendar. Homi doesn't fail quietly: it tells her once what happened and what to do.

**Why this priority**: Someone who trusts the calendar will miss an appointment if it silently stops.

**Independent Test**: While connected, delete the "Homi" calendar (then, separately, withdraw access), change an appointment in Homi, and see the notification and the screen's message.

**Acceptance Scenarios**:

1. **AC-5.1** — **Given** a connected adult, **When** the "Homi" calendar was deleted in Google, **Then** at the next change Homi stops syncing, sends one notification "Your Google Calendar stopped updating" that opens the Google Calendar screen, and the screen explains and offers to start again with a new "Homi" calendar. *(default assumed; confirm or change)*
2. **AC-5.2** — **Given** the adult withdrew Homi's access in Google, **When** Homi next syncs, **Then** the same happens, and the screen offers "Connect Google Calendar" again.
3. **AC-5.3** — **Given** Google is unreachable or busy, **When** a change can't be sent, **Then** saving in Homi still works at once, and Homi keeps retrying until the entry matches; only after 24 hours without success is the adult told, once, and retrying goes on. *(24 hours: default assumed; confirm or change)*
4. **AC-5.4** — **Given** several changes to one appointment while Google was unreachable, **When** Google answers again, **Then** the entry shows the latest state, once.
5. **AC-5.5** — **Given** the new notification type, **When** the adult opens Profile → Notifications, **Then** "Google Calendar" can be turned off like the other types, and it's always kept in the notification list (spec 008).

---

### User Story 6 - Stopping, leaving and privacy (Priority: P1)

Dana can stop at any time. Homi can never see her other calendars, and when she leaves the house, the house's plans leave her Google Calendar.

**Why this priority**: A personal calendar is sensitive, and the house's plans belong to the house.

**Independent Test**: The isolation and role tests below, disconnecting and leaving with a connected account, and a production check with the release switch off.

**Acceptance Scenarios**:

1. **AC-6.1** — **Given** a connected adult, **When** they tap "Disconnect Google Calendar" and confirm, **Then** the "Homi" calendar is removed from their Google account, syncing stops and Homi forgets its access. The confirmation says the calendar will be removed, along with anything they added to it themselves. *(removing the calendar, rather than leaving entries that no longer update: default assumed; confirm or change)*
2. **AC-6.2** — **Given** a connected adult who leaves the house, is removed from it or erases their account, or whose house is deleted, **When** that happens, **Then** the same is done. *(default assumed; confirm or change)*
3. **AC-6.3** — **Given** AC-6.1 or AC-6.2 while Google can't be reached, **When** it happens, **Then** it isn't held up: syncing stops at once, Homi retries the removal for up to 24 hours and then forgets the access either way. When disconnecting, the screen says the calendar may have to be deleted by hand. *(24 hours: default assumed; confirm or change)*
4. **AC-6.4** — **Given** an adult connecting, **When** Google asks for permission, **Then** Homi asks only to make its own calendar and manage the entries in it, and to know the account's address; never to see or change their other calendars.
5. **AC-6.5** — **Given** an adult who also exports to Google Sheets, **When** they connect or disconnect either one, **Then** the other keeps working, and so does the nightly backup.
6. **AC-6.6** — **Given** a kid profile, an outsider or a member of another house, **When** they try to reach another person's connection or make Homi sync to it, **Then** they get "not found" or are refused, and nothing is written anywhere.
7. **AC-6.7** — **Given** Homi's stored access to an adult's calendar, **When** anything other than that adult's own sync would use it, **Then** it can't: no other member, house or screen can read or use it, and it's never shown, logged or sent to the browser.
8. **AC-6.8** — **Given** production with this feature's release switch off, **When** anyone uses Homi, **Then** there's no "Google Calendar" in Profile and no such notification setting, its pages answer "page not found", and nothing is synced.
9. **AC-6.9** — **Given** the privacy page, **When** it's read, **Then** it says that an adult who connects gives Homi access only to the calendar Homi makes, what goes into it (titles, times, locations and a link), and how to stop it.

### Edge Cases

- **An appointment or event that moves to a past date** keeps its entry, at the new time.
- **An appointment the adult both owns and links to an event they attend**: both appear, as they do in Homi's calendar.
- **An event with no adult participants** reaches nobody's Google Calendar.
- **To-dos** never appear, with or without a due date (owner, 2026-12-26). A renewal task is a to-do.
- **The adult connects a different Google account** from the one they sign in to Homi with: allowed; the screen shows the connected address.
- **Two adults connect the same Google account**: each gets their own "Homi" calendar in it.
- **Connecting twice** (two taps, two devices): one connection and one "Homi" calendar.
- **The adult renames, recolours or hides the "Homi" calendar**: Homi leaves that alone and keeps syncing.
- **Someone shares the "Homi" calendar with others in Google**: that's their choice; Homi neither sees nor changes it.
- **A deleted house that is restored**: its adults connect again.
- **Many changes at once** (a repeating appointment changed "from now on"): all of them arrive, even if Google limits how fast (AC-5.3).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Homi MUST let any adult connect and disconnect their own Google Calendar, asking Google only for access to a calendar Homi makes (AC-1.1–1.3, AC-6.1, AC-6.4).
- **FR-002**: On connecting, Homi MUST make one calendar named "Homi" and fill it with the adult's accepted appointments and events from today on (AC-1.2, AC-1.4, AC-1.5).
- **FR-003**: Homi MUST sync an appointment only to its assignee, only once it's accepted, and an event to each connected adult participant; to-dos never (AC-3.1, AC-3.2, AC-3.6).
- **FR-004**: An entry MUST carry only the title, date and time, location and a link to Homi, with no Google reminder and no invitations; the link MUST open only for members of the house (AC-2.1–2.6).
- **FR-005**: Every change in Homi that affects an entry MUST reach Google Calendar as one correct entry, or its removal, without duplicates (AC-3.3–3.9, AC-5.4).
- **FR-006**: Changes made in Google Calendar MUST NOT change anything in Homi; Homi's next change MUST restore its own title, time and location (AC-4.1–4.4).
- **FR-007**: A problem with Google MUST NOT stop or slow down saving in Homi; unsent changes MUST be retried until they succeed or the connection ends (AC-5.3, AC-5.4).
- **FR-008**: When the calendar or the access is gone, Homi MUST stop and notify the adult once; when Google is only unavailable, it MUST notify once after 24 hours (AC-5.1–5.3).
- **FR-009**: The new notification type MUST follow spec 008's rules (AC-5.5).
- **FR-010**: The screen MUST show the connected account, when it was last updated and whether that worked (AC-1.6).
- **FR-011**: When an adult disconnects, leaves, is removed or erases their account, or the house is deleted, Homi MUST stop at once, remove the "Homi" calendar if it can, and forget its access (AC-6.1–6.3).
- **FR-012**: Homi's access to an adult's calendar MUST be kept secret, used only for that adult's own sync, and never shown, logged or sent to a browser (AC-6.6, AC-6.7).
- **FR-013**: The calendar connection and the Google Sheets connection MUST be independent (AC-6.5).
- **FR-014**: Everything in this spec MUST be behind a new release switch, off in production until the owner turns it on (AC-6.8).
- **FR-015**: The privacy page MUST describe the calendar access and what's sent (AC-6.9).
- **FR-016**: All of it MUST work at phone size and on a laptop window, in Hebrew and English, with Homi's usual accessibility.

### Key Entities

- **Calendar connection**: one adult's permission for Homi to manage its own calendar in their Google account; which account, which calendar, when it was made, when it last updated and whether that worked, and why it ended. Belongs to the adult in their house; its access is secret.
- **Synced entry**: the link between one appointment or event in Homi and its entry in one adult's "Homi" calendar, and whether the entry is up to date.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An adult goes from opening the screen to seeing their appointments in Google Calendar in under 2 minutes, Google's permission screen included.
- **SC-002**: While Google is available, at least 95% of changes made in Homi are in Google's calendar within 1 minute, and all within 10 minutes. (A phone's calendar app may take longer to show them; Homi can't control that.)
- **SC-003**: Over the automated tests, after any sequence of changes, each connected adult's "Homi" calendar holds exactly the entries it should: none missing, extra or doubled.
- **SC-004**: Saving an appointment or event takes no noticeably longer with a connected calendar than without one, also while Google is unavailable.
- **SC-005**: Syncing never stops silently: over the automated tests, every lost-access or deleted-calendar case notifies the adult at the next sync, and every longer outage after 24 hours.
- **SC-006**: The isolation tests prove zero cross-house, kid or outsider access, and that Homi's stored access never reaches a browser or a log.
- **SC-007**: 100% of the acceptance scenarios in this spec are covered by an automated test and a manual test step.

## Out of Scope

- Changes made in Google Calendar flowing back to Homi, and showing the adult's other Google events in Homi (owner, 2026-12-26: one way).
- To-dos, bills, shopping and document expiry dates in Google Calendar.
- Writing to the adult's main calendar or one they choose (owner, 2026-12-26: a separate calendar).
- Inviting guests or members through Google.
- Apple Calendar, Outlook and a calendar feed link.
- Choosing which kinds of thing sync, or syncing the whole house's appointments to one person.

## Assumptions

- **Google's permission.** Google offers a permission limited to calendars the app itself makes ([Google's list](https://developers.google.com/workspace/calendar/api/auth), read 2026-12-26). That page doesn't say whether it counts as "sensitive". If it does, Google shows an "unverified app" warning before connecting and allows at most 100 new users until Homi passes a review ([Google's rules](https://support.google.com/cloud/answer/7454865)). **The plan must settle this first**, and come back to the owner if a review or warning is needed.
- The Google Calendar service is free within its usage limits, which a few houses stay far inside; the plan confirms it and records it as a new external service in the decision log.
- The adult may connect a Google account other than the one they sign in with, as with the export (spec 011).
- Homi already creates a repeating task's occurrences ahead of time (spec 007); this spec doesn't change how far.
- The calendar's name is "Homi" in both languages.
- The release switch is named `calendar`.
