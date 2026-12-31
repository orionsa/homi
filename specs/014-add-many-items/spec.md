# Feature Specification: Add many shopping items at once

**Feature Branch**: `014-add-many-items/spec`

**Created**: 2026-12-31

**Status**: Approved by the product owner on 2026-12-31, with every "default assumed" point accepted

**Input**: User description: "I want to be able to edit a long list with fewer clicks: I don't want to click add every time. The input should be able to get a list separated by line breaks and create a few items in the list. If an item already has a category in our database, that's fine; if not, add it without a category (if it gets one later, keep it permanently)."

**Sources**: [shopping.md](../../docs/product/shopping.md), [spec 005](../005-shopping/spec.md) (the add field, groups, quantities), [constitution](../../.specify/memory/constitution.md).

## Overview

Today each shopping item is added on its own. This spec lets an adult type or paste a whole list, one item per line, and add it with one tap.

- Homi reads a number at the start or end of a line as the quantity.
- Each item gets the group the house already uses for it. "Category" in the request is the item's **group** (dairy, bakery...), not a money category.
- An item with no known group goes under **"Other"**, the group that already means "none". Once someone gives it a group, Homi remembers it.

It changes these criteria of spec 005: AC-1.2 and AC-1.3 (Enter no longer adds), AC-1.8 (a quantity typed for an item already on the list), and with them the add field in AC-1.9 and AC-2.3.

## Clarifications

### Session 2026-12-31

- Q: How does the add field take several items? → A: One field that grows. Enter starts a new line, and one tap on Add adds everything. Tapping a suggestion while there's only one line still adds it at once.
- Q: What if a line names an item that's already on the list? → A: Its quantity is updated. A line with no number leaves it unchanged. The message says how many were added, updated or already there.
- Q (with the plan): What about names saved with a number in them before this feature, such as "2 pita bread"? → A: The number is the quantity when the rest of the line is a known name too. (AC-1.5)
- Q (with the plan): How does "1 kg tomatoes" stay a name? → A: Homi knows a short list of weight and volume words; other words aren't special. (AC-1.4)

Everything marked *(default assumed; confirm or change)* is a proposed answer the request and the product docs don't give.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Add a whole list in one go (Priority: P1)

An adult pastes six lines from a note into the Supermarket list and taps "Add 6 items". All six are on the list, "pita bread" and "lettuce" with quantity 2.

**Why this priority**: It's the request itself.

**Independent Test**: Paste the example list below into a list that has none of the items, tap Add once, and compare.

| Line | Name | Quantity |
| --- | --- | --- |
| milk | milk | |
| eggs | eggs | |
| tomato | tomato | |
| toilet paper | toilet paper | |
| 2 pita bread | pita bread | 2 |
| lettuce 2 | lettuce | 2 |

**Acceptance Scenarios**:

1. **AC-1.1** — **Given** the add field, **When** an adult presses Enter or pastes text with line breaks, **Then** each line stays on its own line, the field grows to show them (scrolling inside once it's tall), and nothing is added yet.
2. **AC-1.2** — **Given** text in the field, **When** it holds one or more items, **Then** the button says how many it will add; empty lines don't count, and with no items it can't be tapped.
3. **AC-1.3** — **Given** several lines, **When** the adult taps Add, **Then** every line becomes an item with one tap, the field empties and stays ready for more, and a message says how many were added, updated and already there.
4. **AC-1.4** — **Given** a line whose first or last word is a whole number from 1 to 999, **When** it's added, **Then** the number is the quantity and the rest is the name. If both are numbers, the last one is the quantity. Any other line is all name ("milk 3%"). A number followed by a weight or volume (kg, gram, liter, ק״ג, גרם, ליטר and the like) also stays in the name ("1 kg tomatoes"); other words aren't special ("2 packs of rice" is "packs of rice", quantity 2).
5. **AC-1.5** — **Given** a line that is, as a whole, a name the house has used before ("7 up"), **When** it's added, **Then** it's that item, and its number isn't taken as a quantity. The exception: when the rest of the line is also a name the house has used, the number is the quantity ("2 pita bread", once saved as a name, when "pita bread" is known too).
6. **AC-1.6** — **Given** a single line, **When** the adult taps a suggestion, **Then** it's added at once, as today, with the quantity typed on the line if there is one.
7. **AC-1.7** — **Given** several lines, **When** the adult taps a suggestion for the line they're typing, **Then** it completes that line, keeps its quantity, and nothing is added until Add. *(default assumed; confirm or change)*
8. **AC-1.8** — **Given** the add field on a list, in shopping mode or in "+" → "Shopping item", **When** several lines are added, **Then** it works the same in all three; "+" then goes back, as it does today.

---

### User Story 2 - Groups are filled in and remembered (Priority: P1)

"Milk" lands under Dairy because the house had it there before. "Tahini cookies" is new, so it lands under Other. Someone moves it to Snacks, and from then on it always arrives under Snacks.

**Why this priority**: Without it, a long list arrives as one unsorted pile.

**Independent Test**: Add a new name, give it a group, remove it, and add it again as part of a pasted list: it has the group.

**Acceptance Scenarios**:

1. **AC-2.1** — **Given** a line whose name is one of the list's regular items, **When** it's added, **Then** it gets that item's group and not-must mark, and its default quantity unless the line has one. *(the default quantity and not-must mark, as when tapping its suggestion: default assumed; confirm or change)*
2. **AC-2.2** — **Given** any other name the house has had on a list, **When** it's added, **Then** it gets the group it had last, ignoring case and extra spaces.
3. **AC-2.3** — **Given** a name new to the house, **When** it's added, **Then** it goes under "Other", and adding doesn't stop to ask for a group.
4. **AC-2.4** — **Given** an item under "Other", **When** an adult gives it a group, **Then** every later add of that name in the house gets that group, even if the item was removed or its trip has ended.
5. **AC-2.5** — **Given** a regular item under "Other", **When** an adult gives it a group on the current list, **Then** the regular item gets it too, so the next list starts with it. A regular item that already has another group changes only in the list's settings, as today. *(default assumed; confirm or change)*

---

### User Story 3 - Lines that repeat or can't be saved (Priority: P2)

Lettuce is already on the list. Pasting "lettuce 2" sets its quantity to 2 instead of adding a second lettuce.

**Why this priority**: Pasted lists often overlap with what's there, and a long list must never be lost.

**Independent Test**: With lettuce and milk (quantity 3) on the list, add "lettuce 2", "milk" and "rice"; then try a list with a line that's too long, and one with the connection off.

**Acceptance Scenarios**:

1. **AC-3.1** — **Given** an item already on the list, **When** a line names it with a quantity, **Then** its quantity becomes that one and nothing else about it changes, including whether it's in the cart.
2. **AC-3.2** — **Given** an item already on the list, **When** a line names it without a quantity, **Then** it stays unchanged and counts as already there. If it was the only line, Homi shows the existing item, as today.
3. **AC-3.3** — **Given** the same name on two lines, **When** they're added, **Then** there's one item, with the last quantity given. *(default assumed; confirm or change)*
4. **AC-3.4** — **Given** a line whose name is over 60 characters, or more than 100 items, **When** the adult taps Add, **Then** nothing is added, Homi says which line or limit is the problem, and the text stays to be fixed. *(100: default assumed; confirm or change)*
5. **AC-3.5** — **Given** a list that couldn't be saved, **When** it fails, **Then** none of it is added, Homi says it wasn't saved, and the text stays in the field to try again.
6. **AC-3.6** — **Given** text in the add field of a quick list, on its page or in shopping mode, **When** the other adult finishes or deletes that list, **Then** the screen says so, as today, and still shows the typed text so it can be copied. Nothing is added. With no text, the screen is as today. A recurring list that is deleted does the same. *(added 2026-12-31 after the review of #182, agreed by the product owner; built in T005)*

### Edge Cases

- **A line with only a number** ("2"): it's a name, as it would be today.
- **Hebrew, English and mixed lines**: "first" and "last" follow reading order, so "2 פיתות" and "חסה 2" both give quantity 2.
- **The other adult adds the same name at the same moment**: one item is kept, and the line is treated as naming an item already there.
- **The trip is finished while the list is being typed**: nothing is added to the finished trip; the text stays, and Add then goes to the new current list.
- **A misspelled name** ("lattuce"): it's a new name, added as typed.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The add field MUST accept several lines, typed or pasted, and add them all with one tap (AC-1.1 to AC-1.3).
- **FR-002**: Homi MUST read a whole number at the start or end of a line as the quantity, with the exceptions in AC-1.4 and AC-1.5.
- **FR-003**: Suggestions MUST keep working: one tap adds with a single line, and completes the line with several (AC-1.6, AC-1.7).
- **FR-004**: The field MUST behave the same on a list, in shopping mode and in "+" (AC-1.8).
- **FR-005**: An added item MUST get the group the house knows for its name, or "Other" (AC-2.1 to AC-2.3).
- **FR-006**: A group given to an item MUST be remembered for its name in that house (AC-2.4, AC-2.5).
- **FR-007**: A name MUST never be on one list twice; a quantity given for an item already there MUST update it (AC-3.1 to AC-3.3).
- **FR-008**: A list MUST be saved whole or not at all, and the text MUST NOT be lost when it isn't saved (AC-3.4 to AC-3.6).

### Key Entities

- **Line**: one row of the add field. A name and an optional quantity. Not stored.
- **Trip item** and **regular item**: as in spec 005; nothing new is stored about them.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The example list goes from pasted to on the list with one tap.
- **SC-002**: A pasted list of 30 items appears on the list within 2 seconds on an ordinary connection.
- **SC-003**: An item given a group once never has to be given it again in that house.
- **SC-004**: No failed add loses typed text.

## Out of Scope

- Units as quantities ("1 kg tomatoes", "x2"), and removing bullets or numbering ("- milk", "1. milk") from pasted text.
- Correcting spelling, or guessing a group for a name the house has never used.
- Adding many regular items at once in a list's settings, or in house setup.
- Undoing a whole added list in one tap; items are removed one by one, as today.

## Assumptions

- Any adult who can add an item today can add many; kids still have no access.
- Quantity stays free text on the item itself, so "1 kg" can still be set there.
- It works online only, like the rest of shopping (spec 005, AC-1.7).
- Groups stay the fixed list of spec 005, AC-3.3.
