# Quickstart: checking "add many items" by hand

The whole tour. Each task's pull request has its own "How to test".

## Before you start

- A preview link, or locally `npm run db:reset && npm run seed`, then `npm run dev`.
- House A's two adults in two browsers, on a laptop. Use dev tools for phone size.
- **Needs a real phone** (goes in `docs/pre-production-checks.md`): pasting a list from WhatsApp or Notes, and the keyboard's Enter key making a new line.

## Scenario 1: A whole list (US1)

1. In a list without these items, paste `milk`, `eggs`, `tomato`, `toilet paper`, `2 pita bread`, `lettuce 2`, one per line. The field grows, nothing is added, and the button says "Add 6 items". (AC-1.1, AC-1.2)
2. Tap it. Six items; pita bread and lettuce have quantity 2; the message says 6 added; the field is empty and ready. The other browser shows them within a few seconds. (AC-1.3, AC-1.4)
3. Add `milk 3%` and `1 kg tomatoes`: both are names, with no quantity. (AC-1.4)
4. Add `7 up 2`: "7 up", quantity 2. Then on another list add `7 up`: it's "7 up" with no quantity. (AC-1.5)
5. Type part of a past item's name on one line and tap its suggestion: added at once. (AC-1.6)
6. Type `rice`, Enter, then part of a past name, and tap its suggestion: the line is completed and nothing is added until Add. (AC-1.7)
7. Add two lines in shopping mode, then two from "+" → "Shopping item": the same, and "+" goes back. (AC-1.8)

## Scenario 2: Groups (US2)

1. Give a regular item a default quantity and "not-must" in the list's settings, remove it from the current list, and add its name in a list: it has its group, quantity and mark. (AC-2.1)
2. Add an item the house had before, in other letters' case: the group it had. (AC-2.2)
3. Add `tahini cookies`: under "Other", with no question asked. (AC-2.3)
4. Move it to Snacks, remove it, and add it again in a list of three: under Snacks. (AC-2.4)
5. Make a regular item under "Other", start a new list, and give it a group there: the list's settings show it too. (AC-2.5)

## Scenario 3: Repeats and failures (US3)

1. With lettuce and milk (quantity 3) on the list, add `lettuce 2`, `milk`, `rice`: lettuce is 2, milk still 3, rice is new; the message says 1 added, 1 updated, 1 already on the list. (AC-3.1, AC-3.2)
2. Check lettuce in shopping mode, then add `lettuce 4`: 4, still in the cart. (AC-3.1)
3. Add only `milk`: the existing item opens. (AC-3.2)
4. Add `bread`, `bread 3`: one bread, quantity 3. (AC-3.3)
5. Add a list with one line over 60 characters: nothing is added, the message names the line, the text stays. The same with 101 lines. (AC-3.4)
6. In dev tools go offline and add two lines: "Not saved", the text stays. Go online and tap Add: added once. (AC-3.5)

## Automated

`npm run check`, then `npm run test:integration` and the shopping browser tests.
