---
description: "Tasks for spec 014 — Add many shopping items at once"
---

# Tasks: Add many shopping items at once

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/shopping.md](contracts/shopping.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution IV).
- Every acceptance criterion appears in the name of at least one automated test, with the spec number first: `"014 AC-1.4 a number at either end of a line is the quantity"` (decision #54).
- `npm run check:ac` requires a criterion's test once a ticked task lists it under **Covers**, and every criterion once all tasks are ticked.
- No manual-only exceptions.

**Organization**: one task = one pull request on branch `014-add-many-items/<task-id>` into `main`, or a batch of consecutive tasks when the product owner calls `/batch-tasks`.

**"(… part)" in Covers**: the task builds and tests that part of the criterion; another task does the rest.

**Release switch**: none (research R6). T001 is complete by itself, T002 and T003 show nothing new to members, and T004 brings the whole feature.

**In every task with a screen**: only `@/ui` components, all text in he and en, logical start/end layout, 320 px to a computer, and both of spec 012's looks while both exist.

**Owner first**: nothing. No setting, account or decision is needed before any task.

`(shell)/` stands for `src/app/(app)/(shell)/`.

---

## Phase 1: Setup

No setup task: no new package, migration or setting.

## Phase 2: Foundational

No separate task: each task below stands on what exists.

---

## Phase 3: User Story 2 - Groups are filled in and remembered (Priority: P1)

**Goal**: a group given to an item once is never forgotten. It comes first because it's useful on today's screens, and T002 needs its lookup.

**Independent test**: give a new item a group, remove it and add it again: it has the group.

- [x] T001 [US2] Remember an item's group for good, in src/modules/shopping/known-items.ts
  - **Blocked by**: none
  - **Covers**: AC-2.4, AC-2.5
  - **Files**:
    - src/modules/shopping/known-items.ts (new), commands/addItem.ts, commands/updateItem.ts, queries/suggestItems.ts;
    - tests/integration/shopping-groups.test.ts (new); docs/architecture/architecture.md (change-log line), specs/005-shopping/spec.md (a note at AC-1.3).
  - **Acceptance criteria**:
    - `known-items.ts` answers, for many names in one call, which group each one gets by [research R4](research.md#r4-remembering-a-group). It takes the regular items of one list and the house's items, removed ones included, and skips "Other".
    - `addItem`, for a typed name or a tapped regular item, and `suggestItems` use the same rule. A removed item is still not suggested.
    - `updateItem` with a group other than "Other" also sets it on that list's regular item of the same name when that one is under "Other" ([data-model.md](data-model.md#a-group-given-to-an-item)), in the same transaction. A regular item with another group, or on another list, doesn't change.
    - No migration.
  - **Tests**:
    - Integration "014 AC-2.4 a group is remembered after the item is removed, after its trip ends, and after an add under Other".
    - Integration "014 AC-2.5 a regular item under Other gets the group given on the list, and one with a group keeps its own".
    - Integration: another house's items never decide a group; another case and extra spaces are the same name; the regular item's change is in the audit log.
  - **How to test manually** (preview link, laptop):
    1. On the Supermarket list add `tahini cookies`: it's under Other. Move it to Snacks and sweets, remove it, and add it again: it's under Snacks and sweets.
    2. In the list's settings add a regular item under Other. Start a new list by finishing a trip, and give the item a group on it. The settings show the new group.
    3. On the list, change the group of a regular item that already has one. The settings still show the old one.

**Checkpoint**: groups stick, on today's screens.

---

## Phase 4: User Stories 1 and 3 - Add a whole list; repeats and failures (Priority: P1, P2)

**Goal**: many lines, one tap, nothing lost. The two stories share one command and one field, so they're built together.

**Independent test**: quickstart scenarios 1 and 3.

- [x] T002 [US1] Add a whole list in one transaction with `addItems`, in src/modules/shopping/commands/addItems.ts
  - **Blocked by**: T001
  - **Covers**: AC-1.4, AC-1.5, AC-2.1, AC-2.2, AC-2.3 (server part), AC-3.1, AC-3.2 (server part), AC-3.3, AC-3.4 (server part), AC-3.5 (server part)
  - **Files**:
    - src/lib/item-lines.ts and item-lines.test.ts (new; in `src/lib` because the field uses it in the browser, where the module's `index.ts` can't be loaded), src/modules/shopping/commands/addItems.ts (new);
    - src/modules/shopping/known-items.ts, schemas.ts, schemas.test.ts, errors.ts, errors.test.ts, index.ts, queries/getCurrentTrip.ts;
    - messages/he.json, messages/en.json ("shoppingErrors": the two new codes);
    - tests/integration/shopping-add-many.test.ts (new), tests/integration/shopping-access.test.ts (the new command).
  - **Acceptance criteria**:
    - `itemLines` and `readLine` follow [research R2](research.md#r2-reading-a-line), including the weight and volume words in both languages. `Line.name` and `Line.quantity` keep the rules in [data-model.md](data-model.md#a-line-not-stored).
    - The known-name rule (R2, step 4) is in the command: a whole line that's a known name wins, unless the rest of the line is known too.
    - `addItems` has the input, result and refusals in [contracts/shopping.md](contracts/shopping.md#module), and stores what [data-model.md](data-model.md#what-an-added-line-stores) says.
    - Everything is in one transaction, and two lists added at once never block each other ([research R3](research.md#r3-saving)). The number of queries doesn't grow with the number of lines.
    - `line-too-long` names the line. After any refusal, nothing has changed.
    - `getCurrentTrip` orders items added at the same moment by name.
  - **Tests**:
    - Unit "014 AC-1.4 a number at either end of a line is the quantity": the six example lines, `7 up 2`, `milk 3%`, `1 kg tomatoes`, `1 ק״ג עגבניות` with each kind of quote mark, `2 פיתות`, `חסה 2`, `0 milk`, `1000 nails`, `2`, Windows line breaks and empty lines.
    - Integration "014 AC-1.5 a known name keeps its number, unless the rest is known too" (`7 up`; `2 pita bread` with and without `pita bread`; a removed name doesn't count).
    - Integration "014 AC-2.1 a regular item's name brings its group, not-must mark and default quantity", "014 AC-2.2 a past name gets its last group", "014 AC-2.3 a new name goes under Other".
    - Integration "014 AC-3.1 a quantity updates the item already there and leaves its check", "014 AC-3.2 no quantity leaves it unchanged", "014 AC-3.3 a name on two lines is one item with the last quantity".
    - Integration "014 AC-3.4 a long line or a 101st item adds nothing", "014 AC-3.5 a failure part-way adds nothing".
    - Integration: two overlapping lists added at once give one item per name and both succeed; a finished trip is `not-current`; another house's trip is `not-found`; 100 lines use as many queries as 2.
  - **How to test manually**: nothing to see yet.
    1. On the preview, add, change and check one item as before: nothing is different, except that items added at the same moment (a new list's regular items) are in alphabetical order within their group.

- [x] T003 [P] [US1] Add a text box with suggestions and a button, in src/ui/components/SuggestingTextArea.tsx
  - **Blocked by**: none
  - **Covers**: AC-1.1 (component part), AC-1.7 (component part)
  - **Files**:
    - src/ui/components/SuggestingTextArea.tsx and SuggestingTextArea.test.tsx (new), src/ui/index.ts;
    - src/app/dev/ui/sections/InputSection.tsx, messages/he.json, messages/en.json (gallery samples);
    - tests/e2e/suggesting-text-area.spec.ts (new: typing, pasting, the keys and picking, in a real browser), tests/e2e/gallery.spec.ts;
    - docs/architecture/ui-components.md (the component, a change-log line).
  - **Acceptance criteria**:
    - The props in [contracts/shopping.md](contracts/shopping.md#component), and the behaviour in [research R5](research.md#r5-the-field): it grows from one line to about eight and then scrolls; Enter makes a line; suggestions are for the line the cursor is on and open below the button; the arrow keys, Enter and Escape as R5 says.
    - Enter while a keyboard is still composing a word is left to that keyboard.
    - Typed text keeps its own direction. The button and each suggestion are at least 44 by 44 points.
    - It knows nothing about shopping. `Combobox` doesn't change.
  - **Tests**:
    - Component "014 AC-1.1 Enter and pasted line breaks make lines, and nothing is submitted".
    - Component "014 AC-1.7 the suggestion picked is for the line the cursor is on", also when that isn't the last line.
    - Component: the keys; the button disabled and busy; label, hint and error tied to the field.
    - Gallery: the accessibility checks, he and en, light and dark, phone and computer.
  - **How to test manually** (preview link, `/dev/ui`, "Input"):
    1. Type three lines with Enter, then paste ten: the box grows, then scrolls inside.
    2. Type a word that has a suggestion: the list opens under the button and doesn't cover it. Pick one with a click, and one with the arrow keys and Enter.
    3. Repeat step 1 in Hebrew at 320 px wide.

- [x] T004 [US1] Switch the add field to many lines on the list, in shopping mode and in "+", in (shell)/shopping/lists/[id]/AddItemField.tsx
  - **Blocked by**: T002, T003
  - **Covers**: AC-1.1, AC-1.2, AC-1.3, AC-1.6, AC-1.7, AC-1.8, AC-2.3, AC-3.2, AC-3.4, AC-3.5
  - **Files**:
    - (shell)/shopping/lists/[id]/AddItemField.tsx, add-lines.ts and add-lines.test.ts (new: completing a line, and what stays in the field after saving), actions.ts, ListView.tsx, shop/ShopView.tsx, (shell)/shopping/add/QuickAddItem.tsx, (shell)/shopping/shopping-server.ts (a refusal carries its line);
    - src/ui/components/Combobox.tsx (remove `createFirst`, `keepTypedOnBlur`, `onTextChange` and `maxSuggestions` if nothing else uses them), src/ui/components/MoneyDisplay.test.tsx (their tests), docs/architecture/ui-components.md;
    - messages/he.json, messages/en.json;
    - tests/e2e/shopping-add-many.spec.ts (new), tests/e2e/helpers.ts (the field and its button); tests/e2e/shopping-list.spec.ts, shopping-live.spec.ts, shopping-quick.spec.ts, shopping-mode.spec.ts, shopping-add.spec.ts (the Add button instead of Enter);
    - docs/architecture/architecture.md (change-log line), docs/pre-production-checks.md, specs/005-shopping/spec.md (a note that spec 014 changed AC-1.2, AC-1.3 and AC-1.8).
  - **Acceptance criteria**:
    - `addItemsAction` as in [contracts/shopping.md](contracts/shopping.md#action), and the texts there, in he and en with the right plurals.
    - A tapped suggestion: with one line, added at once with the line's quantity; with several, it completes its line and keeps the quantity.
    - The text is cleared only once saved. A second tap while saving does nothing, and text typed meanwhile stays.
    - A trip finished meanwhile: the screen refreshes to the new list, the text stays, and Add goes to the new one.
    - In "+": back with the message, or, when a single line was already on the list and nothing changed, that item opens, as today.
    - One Add makes one call to the app, and another phone with the list open refreshes once for the whole list.
  - **Tests**:
    - Browser "014 AC-1.1 Enter and pasting make lines without adding", "014 AC-1.2 the button counts the items", "014 AC-1.3 one tap adds the whole list and says what happened".
    - Browser "014 AC-1.6 with one line a suggestion is added at once", "014 AC-1.7 with several lines a suggestion completes its line".
    - Browser "014 AC-1.8 the field works the same in shopping mode and in +".
    - Browser "014 AC-2.3 a new name lands under Other without a question", "014 AC-3.2 a single line already there opens the item".
    - Browser "014 AC-3.4 a line too long is named and the text stays", "014 AC-3.5 with no connection nothing is added and the text stays".
    - Browser: the trip finished meanwhile; the other adult sees all the items; 30 pasted items show within 2 seconds locally (SC-002).
  - **How to test manually** (preview link, laptop, two browsers as House A's two adults):
    1. Quickstart scenario 1, all steps.
    2. Quickstart scenario 2, steps 1–4.
    3. Quickstart scenario 3, all steps.
    4. In Hebrew at phone size, paste a Hebrew list with `2 פיתות`, `חסה 2` and `1 ק״ג עגבניות`: quantities 2, 2 and none.
    5. (No checkbox.) Added to pre-production checks: pasting a list from WhatsApp or Notes on a real phone, and the keyboard's Enter key making a new line.

**Checkpoint**: the feature is live once T004 is merged.

---

## Phase 5: User Story 3 - Text typed into a list that ends (Priority: P2)

**Goal**: a pasted list isn't lost when the other adult finishes or deletes the quick list it was typed into. Found by the review of #182; agreed by the product owner on 2026-12-31.

**Independent test**: type three lines into a quick list, delete it in another browser, and copy the lines from the screen that says so.

- [x] T005 [US3] Keep the typed text on screen when a quick list ends, in (shell)/shopping/lists/[id]/ListEnded.tsx
  - **Blocked by**: T004 (#182 merged)
  - **Covers**: AC-3.6
  - **Files**:
    - (shell)/shopping/lists/[id]/TypedText.tsx (new: keeps the text while the screen changes), ListEnded.tsx, AddItemField.tsx, page.tsx, shop/page.tsx;
    - messages/he.json, messages/en.json (one label for the kept text);
    - tests/e2e/shopping-add-many.spec.ts;
    - docs/architecture/architecture.md (change-log line), docs/product/shopping.md (one sentence).
  - **Acceptance criteria**:
    - When a quick list is finished or deleted while its add field has text, "This quick list is finished" or "This list was deleted" also shows that text, with its lines, and it can be selected and copied. This is the same on the list's page and in shopping mode.
    - It's the same whether the screen changes by itself (live update) or after Add is refused.
    - With an empty field, the screen is as it is today.
    - The text stays in the browser, for that list only: it isn't sent or stored on the server, and it's gone once the person leaves the screen.
    - A recurring list that's finished doesn't change: its text stays in the field and goes to the new list. One that's deleted has no new list, so it shows the text too, on the same screen.
    - After Add is refused because the list was deleted, the screen says so (before, it stayed as it was, with only a message). In "+", nothing changes: it doesn't move to another list by itself.
  - **Tests**:
    - Browser "014 AC-3.6 text typed into a quick list stays when the list is finished", after a refused Add, on the list's page and in shopping mode; and the same when it's deleted.
    - Browser "014 AC-3.6 text stays when the screen changes by itself" (live update; runs in CI).
    - Browser: with an empty field nothing extra shows; another list never shows the text.
  - **How to test manually** (preview link, laptop, two browsers as House A's two adults):
    1. Create a quick list and type three lines into it without adding. In the other browser delete the list: the first browser says it was deleted and still shows the three lines. Copy them and paste them into Supermarket.
    2. The same in shopping mode, with the other adult finishing the list instead.
    3. Repeat step 1 with nothing typed: the screen is as it was before.

---

## Phase 6: Polish

No task: documents, texts and tests are part of each task above.

---

## Dependencies and execution order

| Task | Blocked by |
| --- | --- |
| T001 groups are remembered (US2) | — |
| T002 `addItems` (US1, US2, US3) | T001 |
| T003 the text box (US1) | — |
| T004 the three screens (US1, US2, US3) | T002, T003 |
| T005 text kept when a quick list ends (US3) | T004 |

## Parallel opportunities

T003 can be built beside T001 or T002. T002 and T003 both add texts to the message files, so whichever merges second may need a small merge there.

## Implementation strategy

- **First value:** T001 alone fixes forgotten groups.
- **The feature:** T001 to T004. T005 is an improvement after it, in its own pull request. No smaller part of it is worth showing.
- **Batch:** those four fit in one pull request with `/batch-tasks` (about 25 manual checks).
- **Undoing it:** revert T004. No data changes shape.
