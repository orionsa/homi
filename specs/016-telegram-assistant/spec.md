# Feature Specification: An assistant in Telegram

**Feature Branch**: `claude/hopeful-carson-z5af17`

**Created**: 2027-01-02

**Status**: Approved by the product owner on 2027-01-02, with every "default assumed" point accepted

**Input**: User description: "The app isn't user friendly enough and there's no reason to use it like this. Ideally there would be some kind of bot we could talk to, and it adds everything by itself." Product owner's decisions on 2027-01-02: see [Clarifications](#clarifications).

**Sources**: [00-overview.md](../../docs/product/00-overview.md) (principles, phases, "quick add by typing a sentence"), [tasks.md](../../docs/product/tasks.md) (kinds of task, statuses, open pool), [shopping.md](../../docs/product/shopping.md) (lists, groups, quantities), [finance.md](../../docs/product/finance.md#expenses) (expense fields and defaults), [houses-and-members.md](../../docs/product/houses-and-members.md#roles) (roles, leaving), [privacy.md](../../docs/product/privacy.md) (what Homi shares, erasure), [spec 014](../014-add-many-items/spec.md) (adding many shopping items), [architecture.md](../../docs/architecture/architecture.md#processor-time-budget) (processor-time budget).

## Overview

Adding something to Homi today means opening it, tapping "+", choosing what to add and filling in a form. This spec lets an adult write to Homi the way they'd write to a person:

> **Noa:** dentist for Noam Tuesday at 4, we're out of milk, and I paid 240 at the supermarket
>
> **Homi:** Added:
> 📅 Dentist, for Noam, Tue 5/1/2027, 16:00 (open pool)
> 🛒 Milk, in Supermarket
> 💳 ₪240, Supermarket, must, paid by you, today
>
> [Undo] [Open in Homi]

- It happens in **Telegram**, in a private chat with a bot called Homi. All houses use the same bot, and Homi works only in the house of the person writing.
- An outside **AI service** reads the message and proposes what to add. **Homi** decides who is writing, checks the proposal by the same rules as its own forms, and saves it as that person.
- The first version **adds** tasks, appointments, shopping items and expenses, from **text**.

**Actors**

- **Admin**: turns the assistant on or off for the house.
- **Adult**: an admin or adult member. Each links their own Telegram account and writes to the bot.
- **Kid**: no login; can't link or write. Can be "for whom" on a task, as today.
- **Product owner**: creates the bots and the AI keys once, approves the spec and the plan, and tests the finished feature.

## Clarifications

### Session 2027-01-02

- Q: Where do people talk to it? → A: Telegram. Not WhatsApp, because of the risk to the owner's phone number.
- Q: One bot per house? → A: No. One bot for all houses, and a separate one for testing.
- Q: Which AI? → A: Google's Gemini on its free tier, in testing and in production. It must be replaceable by settings alone (address, key and model), with any service that offers the common OpenAI-style interface.
- Q: Is it a problem that Google may read and use the messages? → A: Not for the owner's house. Every other house decides for itself, so it's off until the house turns it on.
- Q: How is it turned on? → A: The flow shown to the owner: an admin turns it on for the house after reading a short note, then each adult links their own Telegram from their profile with a one-time link.

Everything marked *(default assumed; confirm or change)* is a proposed answer that neither the owner nor the product docs gave.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Turn it on and link Telegram (Priority: P1)

Dan, an admin, opens House settings → "Assistant", reads what is sent to Telegram and Google, and taps "Turn on". Noa opens her profile, taps "Connect Telegram", then "Start" in Telegram. The bot greets her by name and says which house she's connected to.

**Why this priority**: Nothing works without it, and it's what keeps one house's data away from another's.

**Independent Test**: Turn it on as an admin, link one adult, and check the greeting, the profile screen and what a stranger gets from the bot.

**Acceptance Scenarios**:

1. **AC-1.1** — **Given** a house where the assistant is off, **When** an admin opens House settings → "Assistant", **Then** they read a note before "Turn on", saying that: messages to the bot pass through Telegram; the message, the members' names and the house's list and category names are sent to an AI service, named on the screen (Google); people there may read them and use them to improve its products; and passwords, ID numbers and card numbers shouldn't be written to the bot.
2. **AC-1.2** — **Given** an adult who isn't an admin, **When** they open the same screen, **Then** they see the note and whether it's on, but can't change it.
3. **AC-1.3** — **Given** the assistant is off for a house, **When** an adult opens their profile, **Then** there's no "Connect Telegram", and a short line says an admin can turn it on.
4. **AC-1.4** — **Given** it's on, **When** an adult taps "Connect Telegram", **Then** Telegram opens on the bot; on a computer Homi also shows a QR code to scan with the phone. Tapping "Start" links that Telegram account to that adult, and the bot answers with their name, their house's name and two examples of what to write.
5. **AC-1.5** — **Given** a connect link, **When** it was already used, is more than 10 minutes old, or a newer one was made, **Then** it links nobody, and the bot says to tap "Connect Telegram" again.
6. **AC-1.6** — **Given** a linked adult, **When** they open their profile, **Then** they see which Telegram account is linked and since when, and "Disconnect", which takes effect at once.
7. **AC-1.7** — **Given** a Telegram account that is already linked to another member, in any house, **When** someone opens a connect link with it, **Then** nothing changes, and the bot says this Telegram account is already connected and must be disconnected there first. It doesn't say whose it is or which house.
8. **AC-1.8** — **Given** an adult who already has a linked Telegram account, **When** they link another one, **Then** the new one replaces the old one, which stops working at once. *(default assumed; confirm or change)*

---

### User Story 2 - Say it, and it's added (Priority: P1)

Noa writes "milk, 2 breads and eggs" from the bus. A few seconds later the bot lists what it added, and the items are on the Supermarket list on Dan's phone.

**Why this priority**: It's the request itself.

**Independent Test**: As a linked adult, send the example messages below and compare Homi's screens with the bot's answers.

| Message | What's added |
| --- | --- |
| "dentist for Noam Tuesday at 4" | Appointment "Dentist", next Tuesday, 16:00, for Noam, no assignee |
| "I need to fix the sink" | To-do "Fix the sink", assigned to the writer |
| "milk, 2 breads and eggs" | Three items on Supermarket, bread with quantity 2 |
| "paid 85 for pizza" | Expense of ₪85, Food out, must, paid by the writer, today, "pizza" |

**Acceptance Scenarios**:

1. **AC-2.1** — **Given** a linked adult, **When** they write a message in Hebrew or English that asks for one or more things, **Then** each is added as if they had added it in Homi, and the bot's answer lists every one with everything it filled in by itself.
2. **AC-2.2** — **Given** a message about a job with a day and a time, **When** it's added, **Then** it's an appointment; without a time it's a to-do, with a due date if a day was given. If it's clearly a meeting or a visit on a day but has no time, the bot asks for the time first, with a "No time" button that makes it a to-do. *(asking: default assumed; confirm or change)*
3. **AC-2.3** — **Given** a day or time written in words, **When** it's read, **Then** it's in the house's time zone: "tomorrow" is counted from when the message was sent; a weekday is the next one still to come (today, if it's that day and the time hasn't passed); and an hour from 1 to 7 with nothing else said is in the afternoon or evening. *(default assumed; confirm or change)*
4. **AC-2.4** — **Given** a task, **When** the message says who does it, **Then** they're its assignee, with the usual rules: the writer's own is accepted, and another adult's waits for their answer and notifies them. **When** it doesn't say, **Then** it goes to the open pool. *(open pool, as in Homi's own form: default assumed; confirm or change)*
5. **AC-2.5** — **Given** shopping items, **When** they're added, **Then** they go to the list named in the message, or to the house's first recurring list when none is named, with the rules of spec 014 for groups, quantities and items already on the list. The answer says which were added, updated or already there. *(the first list: default assumed; confirm or change)*
6. **AC-2.6** — **Given** an expense, **When** it's added, **Then** it has the amount written in the message, the house's category that fits best, and otherwise the defaults of Homi's own form (must, paid by the writer, today) unless the message says otherwise. The store is filled in only when it matches one the house has.
7. **AC-2.7** — **Given** a message with several things, **When** they're saved, **Then** all the complete ones are saved together or none is, and the bot never lists something that wasn't saved.
8. **AC-2.8** — **Given** anything added this way, **When** someone looks at it in Homi, **Then** its author is the person who wrote the message, and it behaves like any other: notifications, calendar sync, budgets and history.
9. **AC-2.9** — **Given** the same message delivered to Homi twice, **When** the second arrives, **Then** nothing is added again.
10. **AC-2.10** — **Given** an answer about something that was added, **When** the adult taps "Open in Homi", **Then** that thing opens (or its list, for shopping items), after signing in if needed.

---

### User Story 3 - Asking when something is missing (Priority: P1)

Noa writes "paid for the plumber". The bot asks "How much was it?". She answers "350" and the expense is added.

**Why this priority**: Without it the assistant either guesses amounts, which breaks "Nothing silently wrong", or fails on ordinary messages.

**Independent Test**: Send an expense without an amount, answer the question, and check that one expense exists with the right amount. Repeat and ignore the question: nothing is added.

**Acceptance Scenarios**:

1. **AC-3.1** — **Given** an expense with no amount, or with an amount that isn't in shekels, **When** the message is read, **Then** nothing is saved for it and the bot asks for the amount in shekels. Homi never saves an amount the person didn't write.
2. **AC-3.2** — **Given** an expense whose category isn't clear, or a name that fits two members or nobody in the house, **When** the message is read, **Then** the bot asks, with a button for each likely answer.
3. **AC-3.3** — **Given** a message where some things are complete and one isn't, **When** it's read, **Then** the complete ones are added at once and the bot asks only about the other. With several incomplete ones it asks one question at a time.
4. **AC-3.4** — **Given** an open question, **When** the adult answers it with text or a button, **Then** the thing is added with the answer. **When** they write something new instead, **Then** the new message is handled, the question is dropped, and the bot says what wasn't added.
5. **AC-3.5** — **Given** an open question, **When** 55 minutes pass with no answer, **Then** it's dropped and nothing is added; an answer that comes later gets "Please write it again in one message". *(55 minutes instead of an hour, so that nothing is kept for more than an hour: approved with the plan)*
6. **AC-3.6** — **Given** a message that asks for nothing Homi can add (a greeting, "what's on tomorrow?", "delete the dentist", an event such as a vacation), **When** it's read, **Then** nothing is added or changed, and the bot says briefly what it can do, with a link to Homi.

---

### User Story 4 - Undo (Priority: P1)

The bot understood "Tuesday" as the wrong week. Noa taps "Undo" and writes it again.

**Why this priority**: Adding without asking first is only acceptable if a mistake costs one tap.

**Independent Test**: Add one message with a task, an item and an expense; tap Undo; none shows in Homi any more, and each is kept as deleted.

**Acceptance Scenarios**:

1. **AC-4.1** — **Given** an answer that lists what was added, **When** the adult taps "Undo", **Then** everything that message added is deleted as if they had deleted it in Homi (kept, and restorable as today), an item whose quantity it changed gets its earlier quantity back, and the answer now says it was undone.
2. **AC-4.2** — **Given** something that was changed or used since (edited, accepted by another adult, marked done, in the cart, refunded), **When** Undo is tapped, **Then** that one stays, the rest is undone, and the bot says what stayed, with a link to it. *(default assumed; confirm or change)*
3. **AC-4.3** — **Given** an answer more than 24 hours old, or one already undone, **When** Undo is tapped, **Then** nothing changes and the bot says why. *(24 hours: default assumed; confirm or change)*

---

### User Story 5 - Nobody else's data, and limits (Priority: P1)

A stranger finds the bot and writes to it. They get one line, and nothing they write is kept or sent on. A house's assistant can never reach another house, whatever anyone writes.

**Why this priority**: Money, kids' names and addresses are at stake, and one shared bot serves every house.

**Independent Test**: With two houses, write from one while naming the other's members, lists and ids, and with text that tells the assistant to ignore its rules; nothing in the other house is shown or changed.

**Acceptance Scenarios**:

1. **AC-5.1** — **Given** a message, **When** it arrives, **Then** the person and the house come only from the linked Telegram account, never from the message or from the AI's answer. Whatever a message says, forwarded ones included, it can only add things to the writer's own house.
2. **AC-5.2** — **Given** a Telegram account that isn't linked, **When** it writes, **Then** the bot says only how to connect; the message isn't sent to the AI service and isn't kept.
3. **AC-5.3** — **Given** a request that doesn't prove it comes from Telegram, **When** it reaches Homi, **Then** it's refused before anything else happens.
4. **AC-5.4** — **Given** the bot is added to a group or channel, **When** anyone writes there, **Then** it handles nothing and leaves.
5. **AC-5.5** — **Given** an adult who left or was removed, a deleted house, or a house where an admin turned the assistant off, **When** the adult writes, **Then** it's treated as switched off from that moment: nothing is sent to the AI service and nothing is added. What was already added stays. Turning it on again brings back the links of adults still in the house. *(links coming back: default assumed; confirm or change)*
6. **AC-5.6** — **Given** a message, **When** it's sent to the AI service, **Then** only this goes with it: the date and time, the house members' names, and the names of its shopping lists, categories and stores, plus the open question if there is one. Never sent: emails, existing tasks, existing expenses or totals, documents, photos, or anything from another house.
7. **AC-5.7** — **Given** a handled message, **When** it's done, **Then** Homi doesn't keep its text. While a question is open, Homi keeps what it needs for it, for at most an hour. Logs never hold message text or names.
8. **AC-5.8** — **Given** an adult who has sent 100 messages that day, or a house that has sent 200, **When** another arrives, **Then** it isn't sent to the AI service, and the bot says the limit is reached, when it resets (midnight in the house's time zone) and that Homi itself works as usual. It says this once a day per person. *(100 and 200: default assumed; confirm or change)*
9. **AC-5.9** — **Given** someone who erases their account, **When** it's erased, **Then** the link and everything Homi kept about their Telegram account are deleted for good.

---

### User Story 6 - When something goes wrong (Priority: P2)

The free AI allowance ran out for today. Noa's message isn't lost without a word: the bot says it wasn't added, and links to Homi.

**Why this priority**: A free service will sometimes say no. A message that silently disappears is worse than no assistant.

**Independent Test**: With the AI service made to fail, to answer with nonsense and to be slow, send a message each time: nothing is added, and the bot says so.

**Acceptance Scenarios**:

1. **AC-6.1** — **Given** the AI service is unavailable, over its allowance or takes more than 30 seconds, **When** a message is handled, **Then** nothing is added, and the bot says it couldn't read it now and that it wasn't added, with a link to Homi.
2. **AC-6.2** — **Given** an AI answer that breaks Homi's own rules (an unknown category, a date that doesn't exist, a negative amount), **When** it's checked, **Then** nothing from it is saved, and the bot asks about the missing part or says it didn't understand.
3. **AC-6.3** — **Given** a voice note, photo, file or sticker, **When** it arrives, **Then** nothing is added, and the bot says it reads only text for now and suggests the microphone on the phone's keyboard.
4. **AC-6.4** — **Given** a message that would add more than 10 tasks and expenses together, or more than 100 shopping items, **When** it's read, **Then** nothing is added and the bot asks to split it. *(10: default assumed; confirm or change)*
5. **AC-6.5** — **Given** the product owner needs to stop the assistant at once, **When** they follow the written procedure, **Then** Telegram stops calling Homi and the rest of Homi keeps working.

### Edge Cases

- **Answer language:** the bot answers in the member's Homi language, whatever language they wrote in. Someone who isn't linked gets Hebrew, like Homi's other screens before sign-in.
- **Mixed Hebrew and English** in one message works like either.
- **An edited Telegram message** changes nothing; the bot handles a message once.
- **Two messages sent quickly** are each handled, in any order, and each gets its own answer and Undo.
- **The same item from both adults at once:** one item on the list, as in spec 014.
- **A new member, category or list** can be named from the next message on.
- **A house with no recurring shopping list:** the bot asks which quick list to use; with no list at all, it says so and links to Shopping.
- **A part of Homi that isn't released:** the bot says it can't add that kind of thing.
- **The person blocked the bot or deleted the chat:** nothing is sent to them; the link stays until disconnected.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The assistant MUST be off for every house until an admin of that house turns it on after seeing the privacy note, and an admin MUST be able to turn it off at any time (AC-1.1 to AC-1.3, AC-5.5).
- **FR-002**: Each adult MUST link their own Telegram account, from inside Homi, with a link that works once and for 10 minutes, and MUST be able to see and end the link (AC-1.4 to AC-1.8).
- **FR-003**: Homi MUST add to-dos, appointments, shopping items and expenses from a text message in Hebrew or English, several in one message (AC-2.1 to AC-2.7).
- **FR-004**: Everything added MUST follow the same rules and permissions as adding it in Homi, and MUST be recorded as added by the writer (AC-2.8).
- **FR-005**: A message MUST be handled at most once (AC-2.9).
- **FR-006**: The bot's answer MUST list what was really saved, with what Homi filled in by itself, and links to it (AC-2.1, AC-2.7, AC-2.10).
- **FR-007**: Homi MUST ask instead of guessing an amount, an unclear person or an unclear category (AC-3.1 to AC-3.5).
- **FR-008**: The assistant MUST NOT change or delete anything except through Undo of its own message (AC-3.6, AC-4.1 to AC-4.3). The one exception is the quantity of an item already on a list, as in spec 014.
- **FR-009**: The person and house MUST come only from the linked account; neither the message nor the AI service may choose them (AC-5.1 to AC-5.5).
- **FR-010**: Homi MUST send the AI service only what AC-5.6 lists, and MUST NOT keep message text beyond AC-5.7.
- **FR-011**: Homi MUST enforce a daily limit per person and per house (AC-5.8).
- **FR-012**: A message that isn't added MUST always get an answer saying so, except above the daily limit, where one answer a day is enough (AC-6.1 to AC-6.4).
- **FR-013**: The AI service MUST be replaceable through settings only: address, key and model. The screen's and the privacy page's name for it MUST be changed with it.
- **FR-014**: Testing and production MUST use separate bots, keys and data.
- **FR-015**: The assistant MUST make no calls to Homi when nobody writes: no polling and no new frequent schedule. The plan states the calls per day.
- **FR-016**: The feature MUST stay hidden in production, for every house, until its release switch is on; and there MUST be a written way to stop it at once (AC-6.5).
- **FR-017**: Before release, the privacy page MUST name Telegram and the AI service, what each receives, and that it's each house's choice. Today it says Homi doesn't share data, so its wording needs the product owner's approval.

### Key Entities

- **House assistant setting**: whether the assistant is on for the house, and who turned it on or off and when.
- **Telegram link**: one member and one Telegram account (its id and display name), since when. At most one per member and one per Telegram account.
- **Connect link**: a one-time invitation for one member, valid 10 minutes.
- **Handled message**: that a message was handled, when, by whom, and what it added, for Undo, the limits and not handling it twice. Never its text.
- **Open question**: what's missing for something not added yet. At most one per member, for at most an hour.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On a fixed set of at least 50 made-up household messages, most of them in Hebrew, at least 90% are added completely right or get the right question, and none saves an amount that wasn't written. The same set is run before changing the AI service or model.
- **SC-002**: 9 times out of 10, the answer arrives within 10 seconds of sending, and a sign that Homi is working on it within 2 seconds.
- **SC-003**: An adult links their Telegram in under a minute, without typing a code or password.
- **SC-004**: No test, including messages written to trick the assistant, shows or changes anything in another house.
- **SC-005**: Undo removes a wrong addition with one tap.
- **SC-006**: 40 messages a day use less than 10% of the free processor time, measured on the test address before release; with no messages, none.
- **SC-007**: After two weeks of real use, the household adds at least half of its new tasks, shopping items and expenses through the assistant. Checked by the product owner; if it's far below, the next step is decided before building more.

## Out of Scope

- Answering questions about what's in Homi ("what's on tomorrow?", "how much did we spend on food?"). Planned as the next step, because it means sending the house's data to the AI service.
- Voice notes, photos of receipts and files.
- Events, repeating tasks, recurring bills, income, refunds, tags, and finishing a shopping trip.
- Changing or deleting things through the chat, other than Undo.
- Homi's notifications in Telegram, groups, WhatsApp, and a chat box inside Homi.
- Setting anything up in the bot itself; settings stay in Homi.

## Assumptions

- Each adult who wants it has Telegram, or will install it. The owner can check this for free before the build by asking their partner to write to them in Telegram, as if to the bot, for a week. Messages from it that go into the test set are rewritten with made-up names, because the repository is public.
- Telegram's bot service and the AI service's free tier stay free and are enough for the houses using it. The plan checks their current limits and terms, including Google's advice not to send personal information on the free tier; the product owner has accepted this for their own house.
- The bots belong to the product owner's Telegram account, and the AI keys to the Google account that owns Homi's Google Cloud app, in Cloud projects separate from sign-in, with billing off.
- All houses share the same free allowance; the limits per house keep one house from using it up alone.
- The product documents change with the plan, once this spec is approved: a new `docs/product/assistant.md`, and the phases in the overview, house settings, profile, privacy and what erasing removes.
- Checks that need the Telegram app on a real phone go in [pre-production checks](../../docs/pre-production-checks.md); Telegram on a computer covers the rest.
