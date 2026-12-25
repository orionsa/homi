# Feature Specification: A new look for Homi

**Feature Branch**: `012-new-look/spec`

**Created**: 2026-12-25

**Status**: Approved by the product owner, 2026-12-25 (PR #156)

**Input**: The product owner finds that the app looks like a generic application, and asked for new designs that change "just the UI without touching the functionality". After seven rounds of mockups (2026-12-21 to 2026-12-25) the owner chose the design and its colours: "I like the ocean and night blue with apricot", then "Yes, two looks".

**Sources**: [ui-ux.md](../../docs/product/ui-ux.md) (Today, personalization, brand, language and layout, basics), [houses-and-members.md](../../docs/product/houses-and-members.md) (setup, house settings), [finance.md](../../docs/product/finance.md#dashboard), [tasks.md](../../docs/product/tasks.md#views), [shopping.md](../../docs/product/shopping.md), [events.md](../../docs/product/events.md), [documents.md](../../docs/product/documents.md#the-list), [spec 006](../006-app-shell/spec.md) (the frame; it left restyling the screens to "a separate spec once this frame is in place"), [spec 008](../008-notifications-today/spec.md), [spec 009](../009-finance-dashboard/spec.md), [constitution](../../.specify/memory/constitution.md), and the owner's private design canvas "Homi UI directions" (pages "Round 7 · Ocean" and "Round 7 · Night blue").

## Overview

Homi works, but it doesn't look like anyone's in particular: white cards with thin outlines, many small texts of the same weight, and one accent colour on the buttons. This spec gives it a look of its own, **sharp and efficient**, without changing what the app does:

- **Two looks:** a house chooses **Ocean** (deep blue with aqua, the default) or **Night blue** (night blue with apricot). Each has a light and a dark mode. They replace today's six accent colours.
- **A summary card:** each main screen opens with one coloured card that answers its main question in one big number, such as how long until the next thing today, or how much was spent this month.
- **Calmer screens:** one typeface, rounder cards on a tinted background instead of outlines, fewer dividing lines, and one main button per card.

Every screen, action, rule and permission stays as it is.

**Actors**

- **Adult**: an admin or adult member; chooses the house's look.
- **Member**: anyone signed in with a house; sees the house's look, in their own light or dark mode.
- **Visitor**: signed out, or signed in without a house; sees Ocean.
- **Product owner**: approves the look in the component gallery and on a preview link, and releases it.

**Words used here**

- **Look**: the set of colours a house chooses, Ocean or Night blue.
- **Mode**: light or dark. It follows the device unless the member sets it on their profile, as today. (The profile calls this setting "Appearance" (מראה), so the house's setting has another name: "House colours".)
- **Summary card**: the coloured card at the top of a main screen.

## Clarifications

### Session 2026-12-25

- Q: What puts you off the first designs? → A: They still look generic, there's too much on the screen, and the colours, fonts and layout are wrong.
- Q: How should it feel? → A: Sharp and efficient.
- Q: May the layout of the screens change? → A: Yes, with the same functions.
- Q: Which colours? → A: Ocean, and night blue with apricot.
- Q: One look that changes between day and night, or two looks that each have both modes? → A: Two looks.

Everything marked *(default assumed; confirm or change)* is a proposed answer that neither the owner nor the product docs give.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Homi looks like Homi, everywhere (Priority: P1)

Noa opens Homi. The page is softly tinted, the cards are white and rounded, the text is crisp in Hebrew and in English, and the colours are the same on every screen she opens. In the evening her phone turns dark, and Homi follows, in the same look.

**Why this priority**: It's the reason for this spec, and everything else is drawn on top of it.

**Independent Test**: On a preview link, open every part of the app in Ocean and in Night blue, in light and in dark, in Hebrew and in English, on phone and computer size. No screen shows the old colours, typeface or outlined cards.

**Acceptance Scenarios**:

1. **AC-1.1** — **Given** a house's look and a member's mode, **When** they open any screen, **Then** its page, cards, buttons, form fields, menus, pop-ups and messages use that look's colours in that mode, with no screen left in the old design.
2. **AC-1.2** — **Given** any text, in either look and mode, **When** it's shown on its background, **Then** it's readable: a contrast of at least 4.5:1, and at least 3:1 for form field outlines and for symbols that carry meaning.
3. **AC-1.3** — **Given** Hebrew and English, **When** text is shown, **Then** both use the same new typeface, loaded from Homi's own address and never from another company's server while someone uses the app.
4. **AC-1.4** — **Given** a warning, an error or a success, **When** it's shown in either look, **Then** it keeps its own colour (orange, red, green), clearly different from the look's colours, and still says what it means in words. "Must" stays green and "nice-to-have" red (spec 009).
5. **AC-1.5** — **Given** member colours and category colours, **When** they're shown in either look and mode, **Then** they're the colours the members and the house chose, member initials stay readable, and category emoji stay.
6. **AC-1.6** — **Given** a visitor (homepage, privacy, terms, sign-in, joining, creating a house, no house), **When** they open Homi, **Then** they see Ocean, in their device's mode.
7. **AC-1.7** — **Given** money that is expected or estimated, **When** it's drawn in the new design, **Then** it stays hatched and labelled as estimated, as today (spec 009, AC-3.6).

---

### User Story 2 - The house chooses its look (Priority: P1)

Dani opens House settings and sees the two looks side by side, each drawn in its own colours. He picks Night blue. The app changes at once, and everyone else in the house sees Night blue on their next screen.

**Why this priority**: "Your house's app" is a product promise, and the owner chose two looks rather than one.

**Independent Test**: As an adult, switch the house from Ocean to Night blue and back, and check a second member's screen after each change. As a newcomer, create a house and choose a look.

**Acceptance Scenarios**:

1. **AC-2.1** — **Given** House settings, **When** an adult opens it, **Then** in place of the accent colour there's "House colours" with two choices, Ocean and Night blue, each showing its own colours and its name, with the house's current one marked.
2. **AC-2.2** — **Given** the two choices, **When** an adult chooses the other one, **Then** the screen previews it at once and it's saved the way the accent colour is saved today; the other members see it on their next screen.
3. **AC-2.3** — **Given** creating a house, **When** the "house" step is shown, **Then** it offers the two looks in place of the accent colour, with Ocean chosen.
4. **AC-2.4** — **Given** a house that existed before this release, **When** the new look is released, **Then** the house is on Ocean, whatever its accent colour was, and an adult can change it. *(default assumed; confirm or change)*
5. **AC-2.5** — **Given** a kid, or a person outside the house, **When** they try to change the look, **Then** it's refused, as the accent colour is today.
6. **AC-2.6** — **Given** a member's own mode (follow the device, light or dark), **When** the house's look changes, **Then** the member's mode stays as they set it.

---

### User Story 3 - One glance is enough (Priority: P1)

Noa opens Today while making coffee. Before reading anything she sees "40 min": the dentist is next. She opens Money and sees ₪6,120.00 spent this month, with a row of small bars showing how much of the budget is used. The details are underneath, as always.

**Why this priority**: "Too much on the screen" was one of the owner's reasons, and the summary card is what makes the design Homi's own.

**Independent Test**: In the seeded house, open each screen in the table and compare its big number with the list or total under it: they always agree.

**What each summary card shows**

| Screen | Big number | Small bars | Also on the card |
| --- | --- | --- | --- |
| **Today** | How long until the next appointment or timed event (AC-3.3) | Today by the half hour, with its appointments and events marked | The next thing's title, time and person; today's date |
| **Money**, the month | The month's expenses | How much of the month's budgets is used | What's left of the budgets, or how much they're over |
| **Tasks**, "My tasks" | How many of the listed tasks are due this week, Sunday to Saturday | One column per day of the week, a block per task | |
| **A shopping list** | How many items are on it | In shopping mode: items in the cart out of all items | Who is going shopping |
| **Events**, "Upcoming" | The day of the month of the next event | | Its weekday, month, time, title, place and participants |
| **Documents** | Days until the soonest expiry in "Renew soon" | How much of its renewal window is left | The document, whose it is, its expiry date and who has the renewal |

**Acceptance Scenarios**:

1. **AC-3.1** — **Given** a screen in the table, **When** it's opened, **Then** its summary card is above its lists, with the number, bars and details the table gives.
2. **AC-3.2** — **Given** a summary card, **When** its number is compared with the same figure elsewhere in the app (the list under it, the month's totals, Budgets), **Then** they're the same, to the agora for money. The card is worked out only from what the member may already see on that screen, and follows that screen's filters and month.
3. **AC-3.3** — **Given** Today's appointments and timed events that haven't started, **When** Today is shown, **Then** the card shows the first of them:
   - starting within 60 minutes: the minutes left ("40 min"), kept up to date while the screen is open;
   - starting later: its start time ("16:30").

   When none is left today, the card shows how many other things "Today" lists. When "Today" lists nothing, there's no summary card. *(default assumed; confirm or change)*
4. **AC-3.4** — **Given** Today's half-hour bars, **When** they're shown, **Then** they run from 07:00 to 22:00, longer when something is earlier or later; an appointment is in its assignee's colour and an event in a neutral one; and the current half hour is marked. *(default assumed; confirm or change)*
5. **AC-3.5** — **Given** a month with budgets, **When** Money's card is shown, **Then** the big number is all the month's expenses, and the bars and "left" are about budgeted categories only and say so, because spending in a category without a budget doesn't count toward them (spec 009, AC-4.4). With no budgets that month, the card has the number alone.
6. **AC-3.6** — **Given** a screen with nothing for its card (no tasks due this week, no upcoming event, nothing in "Renew soon", an empty list), **When** it's opened, **Then** the card is left out and the screen's own list or empty state is shown as today.
7. **AC-3.7** — **Given** a screen reader, **When** it reaches a summary card, **Then** it reads one short sentence with the same facts ("Next: dentist in 40 minutes, at 08:30, Noa"); the bars aren't read out one by one, and nothing is told by colour alone.
8. **AC-3.8** — **Given** a card about one thing (Today's next thing, the next event, the soonest document), **When** it's tapped, **Then** that thing opens, as its row does today.
9. **AC-3.9** — **Given** the calendar and the new-expense form, **When** they're opened, **Then** the month or week, and the amount field, sit on the same coloured card, holding what they hold today and working as they do today.

---

### User Story 4 - Calmer lists, forms and buttons (Priority: P2)

Dani looks at his tasks. Each card holds one thing, each row has a title and one quiet line under it, and the button that matters is the only solid one.

**Why this priority**: It carries the new design into the more than fifty screens without a summary card, and removes the small differences that made the app feel generic.

**Independent Test**: In the component gallery, compare every component with the approved mockups, then walk through the forms and settings on a phone-size screen.

**Acceptance Scenarios**:

1. **AC-4.1** — **Given** a card or a form, **When** it has several buttons, **Then** at most one of them is solid; the others are quiet, and an action that deletes keeps its red.
2. **AC-4.2** — **Given** a list, **When** it's shown, **Then** its rows are separated by space rather than lines, and every row still shows all the facts it shows today.
3. **AC-4.3** — **Given** anything that can be pressed, **When** it's shown, **Then** it's at least 44 × 44, and shows clearly when it's focused with the keyboard, pressed, chosen, busy or unavailable.
4. **AC-4.4** — **Given** the component gallery, **When** the product owner opens it, **Then** every component is shown in both looks and both modes, in Hebrew and in English.
5. **AC-4.5** — **Given** charts (spending by category, the 12-month trend, comparisons, stores), **When** they're shown, **Then** they use the new colours, and every number in them is still readable as text (spec 009, AC-3.9).

---

### User Story 5 - The menu, the sidebar and "+" (Priority: P2)

Noa opens the menu. It's a rounded panel in the house's colour, with the four main parts large and the rest smaller under them.

**Why this priority**: It's on every screen, but it already works well; only its look changes.

**Independent Test**: On phone and computer size, reach every part of the app and add something with "+", as in spec 006.

**Acceptance Scenarios**:

1. **AC-5.1** — **Given** a phone, **When** the menu is opened, **Then** it lists the same items in the same order as today ([ui-ux.md](../../docs/product/ui-ux.md#navigation)), with Today, Tasks, Money and Shopping large, the others smaller, and the current one marked.
2. **AC-5.2** — **Given** a computer, **When** any screen is shown, **Then** the sidebar has the same items, with "+ Add" at its top in the look's bright colour.
3. **AC-5.3** — **Given** the frame's rules in spec 006 (opening and closing the menu, keyboard focus, "Back", room for "+", when "+" is hidden), **When** the new design is on, **Then** they all still hold.
4. **AC-5.4** — **Given** the sections inside a part of the app (Money's, Tasks'), **When** they're shown, **Then** every section is still reachable in one tap from the same bar, with its full name.

---

### User Story 6 - Nothing else changes, and it's released in one go (Priority: P1)

The owner merges the new look piece by piece while the house keeps using Homi. Production looks exactly as before until the owner switches the new look on. Then everything changes at once.

**Why this priority**: `main` goes to production after every merge, and a half-restyled app is worse than either design.

**Independent Test**: With the switch off, production looks and works as before. Switch it on: every screen is in the new look. Switch it off again: the old look is back, with each house's old accent colour.

**Acceptance Scenarios**:

1. **AC-6.1** — **Given** the new look's release switch is off in production, **When** anyone uses Homi, **Then** they see today's design, with their house's accent colour, and no trace of the new one.
2. **AC-6.2** — **Given** the switch is turned on, **When** someone opens their next screen, **Then** the whole app is in the new look, visitors' screens included.
3. **AC-6.3** — **Given** the switch is turned off again, **When** someone opens their next screen, **Then** today's design is back, with the accent colour the house had before.
4. **AC-6.4** — **Given** every action, rule and permission in specs 001–011, **When** the new look is on, **Then** they work as before: their automated tests pass with the switch on and with it off, changed only where a test checks a colour or a layout this spec changes.
5. **AC-6.5** — **Given** Today, **When** it's shown in the new design, **Then** it keeps the house's cover photo, emoji and name, and all nine sections in the order of [ui-ux.md](../../docs/product/ui-ux.md#today-screen), on phones and on computers. The summary card comes after the house's name and before "Waiting for my answer". *(the card's place: default assumed; confirm or change)*
6. **AC-6.6** — **Given** the speed targets, **When** they're measured with the new look on, **Then** they're still met ([ui-ux.md](../../docs/product/ui-ux.md#speed-targets)).
7. **AC-6.7** — **Given** the new look has been on in production for two weeks with no reason to go back, **When** the owner agrees, **Then** the old design, its six accent colours and the switch are removed. *(two weeks: default assumed; confirm or change)*

---

### Edge Cases

- **Very large amounts:** a month of ₪1,234,567.89 fits on the summary card at 320 px wide; the number gets smaller rather than being cut or wrapped.
- **Long names:** a long task, event or document title on the summary card takes up to two lines, then ends with "…". Its full text is on its own page.
- **Many things on one day:** in "My tasks", a day's column shows at most four blocks, and the number stays exact. *(default assumed; confirm or change)*
- **Two things at the same time:** Today's card shows the first in Today's own order, with "+1" for the other.
- **A thing starts while Today is open:** the card moves on to the next one without a refresh.
- **Midnight, and the house's time zone:** "today" and "this week" are the house's, as everywhere else.
- **A month over budget:** the bars are full and the card says how much over, in words, in the over-budget tone.
- **A member's colour close to the look's colour** (a purple member in Night blue, a blue one in Ocean): the avatar and its initials still stand out from the card.
- **Reduced motion:** nothing in the summary card moves.
- **High zoom or large text:** at 200% zoom nothing on a card overlaps or is cut off.
- **A saved look Homi doesn't know:** the house is shown in Ocean.
- **A house created with the new look on, then the switch is turned off:** it's shown in today's default accent colour, teal.
- **Screens added while this is being built** (spec 011's export): they're restyled too, before the release.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The app MUST offer two looks, Ocean and Night blue, each with a light and a dark mode, in place of the six accent colours (AC-1.1, AC-2.1).
- **FR-002**: Any adult MUST be able to choose the house's look in House settings and while creating a house; Ocean MUST be the default (AC-2.1–AC-2.5).
- **FR-003**: The look MUST belong to the house, and the mode to the member (AC-2.2, AC-2.6).
- **FR-004**: Every screen MUST use the house's look, and visitors' screens MUST use Ocean (AC-1.1, AC-1.6).
- **FR-005**: Every text and meaningful symbol MUST pass the contrast in AC-1.2 in all four combinations, checked automatically.
- **FR-006**: One typeface MUST cover Hebrew and Latin letters and be served from Homi's own address (AC-1.3).
- **FR-007**: Status, "must or nice", member and category colours MUST keep their meaning in both looks (AC-1.4, AC-1.5).
- **FR-008**: The screens in User Story 3's table MUST open with a summary card whose figures equal the app's own (AC-3.1–AC-3.6).
- **FR-009**: Summary cards MUST be usable with a screen reader and without telling colours apart (AC-3.7).
- **FR-010**: Lists, forms, buttons and charts MUST follow the new design while keeping every fact and action they have today (AC-4.1–AC-4.5).
- **FR-011**: The menu, sidebar, "+" and section bars MUST take the new design and keep spec 006's behaviour (AC-5.1–AC-5.4).
- **FR-012**: The new look MUST sit behind its own release switch, all of it or none of it, and MUST be reversible (AC-6.1–AC-6.3).
- **FR-013**: No action, rule, permission, notification or stored information MUST change, except the house's look (AC-6.4).
- **FR-014**: Today MUST keep the cover photo, the emoji, the house's name and its nine sections (AC-6.5).
- **FR-015**: Everything MUST work in Hebrew (right-to-left) and in English, from 320 px wide to a computer, following the constitution's principle VI.

### Key Entities

- **House**: gains its **look** (Ocean or Night blue; Ocean unless chosen). Its old accent colour is kept until the old design is removed (AC-6.3, AC-6.7).

Nothing else is stored. Everything on a summary card is worked out when the screen is opened.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The product owner approves the component gallery and each main screen, in both looks and both modes, and says it no longer looks like a generic application.
- **SC-002**: On each screen in User Story 3's table, someone seeing it for the first time can say its main fact (what's next, how much was spent) within 5 seconds.
- **SC-003**: Every text and background pair passes the contrast check in all four combinations: zero failures.
- **SC-004**: Every acceptance test of specs 001–011 that isn't about colour or layout passes unchanged with the new look on.
- **SC-005**: On every summary card in the seeded house, the big number equals the figure it summarizes: zero differences.
- **SC-006**: With the new look on, 9 of 10 screen opens take under 1 second, as before.

## Assumptions

- **What the mockups show but the app doesn't do.** The mockups were drawn to choose a look, and some have controls that don't exist. They'd be new functions, so they're **out of scope**:
  - ticking a task as done from a list (today it's done on the task's page);
  - Accept, Decline and "I'll take it" buttons inside the notification list (today each row opens the thing; the buttons are on the phone's notifications);
  - "I'll take it" on the documents list;
  - checking off shopping items outside shopping mode.
- **What the mockups left out but the app keeps:** the cover photo and house emoji, several of Today's sections, category emoji, filters, Money's section bar, the pie, the trend and the comparison with last month.
- **The typeface** is Google Sans. It's free under an open licence, covers Hebrew and Latin, and replaces Noto Sans in the app. The exact colours are proposed in the plan, starting from the approved mockups, and approved in the gallery.
- **The logo and app icon stay as they are**, white on teal, because the icon is fixed when the app is installed ([ui-ux.md](../../docs/product/ui-ux.md#brand)). Inside the app the mark takes the look's colour, as it takes the accent colour today. *(default assumed; confirm or change)*
- **Names in the app:** "Ocean" (אוקיינוס) and "Night blue" (כחול לילה); the setting is called "House colours" (צבעי הבית), because מראה ("Appearance") is already the personal light or dark setting. *(default assumed; confirm or change)*
- **Product documents** change in the pull requests that build this: ui-ux.md (personalization, Today, brand) and houses-and-members.md (accent colour becomes look).
- **Order:** nothing here depends on spec 011 (export to Google Sheets), which is being built now. Whichever is released second makes sure the export screen has the new look.
- **No new paid service** is needed.
- **Out of scope:** new functions, new screens, a different app icon, more than two looks, a look per member, celebrations (phase 3), and changes to emails or phone notifications.
