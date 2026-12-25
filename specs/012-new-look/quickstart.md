# Quickstart: checking the new look by hand

The whole tour, for the release (T014). Each task's pull request has its own "How to test".

## Before you start

- **Where:** a preview link, or locally `npm run dev` after `npm run db:reset && npm run seed`. The new look is on in both.
- **Who:** House A's two adults in two browsers, with the test logins from your own `.env.local`.
- **Sizes:** dev tools at 390 px and 320 px, and a full laptop window.
- **Mode:** Profile → Appearance, or dev tools' "prefers-color-scheme".
- **Compare with today's design:** in `/dev/ui`, "Show today's design on this preview". Clear it with the link beside it.

## Scenario 1: the gallery (US1, US4)

1. Open `/dev/ui`. Go through Ocean light, Ocean dark, Night blue light and Night blue dark, in Hebrew.
2. Repeat one of them in English: everything is mirrored, in the same typeface.
3. Choose "current": the old design, with its six colours.
4. Move through a few buttons and fields with Tab: the focus ring always shows.

## Scenario 2: the house's look (US2)

1. In House settings, "House colours" shows Ocean and Night blue, with Ocean marked.
2. Choose Night blue: the page changes at once. Leave without saving: Ocean is back.
3. Choose it again and save. In the other browser, open any screen: Night blue. Its light or dark mode hasn't changed.
4. As a newcomer, create a house: the house step offers the two looks, with Ocean chosen.

## Scenario 3: summary cards (US3)

1. **Today:** add an appointment starting in about 5 minutes. The card shows the minutes and goes down by itself. When it starts, the card moves on without a reload.
2. Today's bars show the appointment in its member's colour, with the current half hour marked. Tap the card: the appointment opens.
3. Check that the house's photo, emoji and name are above the card, and "Waiting for my answer" is below it.
4. **Money:** the big number equals the total of the category chart. "Left in budgets" equals the Budgets part. Open a month without budgets: no bars.
5. **My tasks:** count the tasks due this week in the lists. The number is the same.
6. **Shopping:** the number equals the items on the list. In shopping mode, tick two: "2 of …" at once.
7. **Events** and **Documents:** the card is the first one in the list that's coming up. Filter Documents by a member: the card follows.
8. Type a very long title and a ₪1,234,567.89 expense, and look at 320 px: nothing is cut or overlaps.

## Scenario 4: nothing else changed (US4, US5, US6)

1. Reach every item in the menu on a phone and in the sidebar on a computer, and add something with "+".
2. Accept a task, add and undo an expense, finish a shopping trip, renew a document. Everything works as before.
3. Money's estimated amounts are still hatched. "Must" is green and "nice-to-have" red.
4. Sign out: the homepage, sign-in, privacy and terms are in Ocean, in your device's mode.
5. Open an address that doesn't exist: "Page not found", in the new design.

## Scenario 5: the release (US6), in production

1. Before turning it on, production looks as it always has, signed in and signed out.
2. Turn on `look` ([release-switches.md](../../docs/runbooks/release-switches.md)). Reload: the new look on every screen, signed in and signed out.
3. Turn it off: today's design is back, with your house's accent colour. Turn it on again.
4. Time five screens. Each opens in about a second, as before.
