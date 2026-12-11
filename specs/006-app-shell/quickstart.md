# Quickstart: validating the app shell

Manual checks for spec 006, in the order they're done. The automated tests cover the same steps (`tests/e2e/shell/`). Before money is on the frame (T007), skip what mentions money and "+".

## Prerequisites

- **Locally:**
  - `npm run setup:local`, then `npm run dev`;
  - sign in as `admin.a@example.com` with the test password (`TEST_USER_PASSWORD` in `.env.local`).
- **On a pull request's preview link or the test address:** the same login, with the test password from your password manager.
- **Devices:** a phone (or the browser's phone view at 390 × 844) and a computer window at least 1280 px wide.

## Scenario 1 — Phone: the drawer (US1)

1. On a phone, sign in. Home has a top bar with the menu button at the start (the right in Hebrew) and the title "היום". There's no row of buttons on home any more.
2. Tap the menu button. Check the drawer:
   - it slides in from the right over a dimmed screen;
   - it shows the logo, then the house's emoji and name;
   - then **היום, כסף**;
   - then **הגדרות הבית, בני הבית, פרופיל**;
   - then **יציאה**.

   **היום** is marked.
3. Tap **בני הבית**. The drawer closes and Members opens.
4. Open the drawer again. Close it four ways, one at a time:
   - a tap on the dimmed part;
   - a swipe towards the right edge;
   - the phone's back gesture (the screen stays on Members);
   - the close button.
5. On a member's page: the top bar shows "Back" instead of the menu button. Back returns to Members.
6. Open guided setup from the checklist (if a step is left): no menu, no "+".
7. Sign out from the drawer. The sign-in page has no menu.
8. **English:** in your profile, switch to English. The drawer opens from the left, the menu button is on the left, and "+" is in the bottom right corner.

## Scenario 2 — "+" from anywhere (US1, with money)

1. On a phone, on home, Members, Profile and the money screen, "+" sits in the bottom left corner (Hebrew). On each, tap it: quick add opens.
2. On a long screen, scroll to the bottom. The last row and any save button are fully visible above "+".
3. Tap into a text field (for example the profile's name). "+" hides while the keyboard is open.
4. In production with money still off, there's no "+" at all.

## Scenario 3 — Computer: the sidebar and the width (US2)

1. At 1440 px wide, sign in. The sidebar is on the right (Hebrew), always visible:
   - the logo and the house;
   - "+ הוצאה" (with money);
   - then the same items as the drawer.

   There's no menu button.
2. Home: the cards sit in two columns.
3. Members: one row per member, with avatar, first name and role on one line. Profile and House settings: the form is at most about two thirds of the space, not stretched across.
4. With money (T007):
   - the month's totals, "must or nice", "by category" and "bills waiting" sit beside the list of expenses;
   - bills, income, tags, categories, stores and deleted items are rows that use the width.
5. Narrow the window slowly from 1440 px to 1024 px: nothing overlaps or is cut, and there's no sideways scrolling.
6. Go below 1024 px: the sidebar becomes the menu button and the floating "+". Type into a form first: nothing typed is lost.
7. The homepage, sign-in and guided setup: a centred card with the logo, not stretched.

## Scenario 4 — Feedback and speed (US3)

1. Tap a navigation item. It's marked at once, and the loader shows until the screen arrives.
2. Press any save button. Its spinner shows at once, and a second press does nothing.
3. **With money:**
   - delete an expense, then press "ביטול";
   - the message stays and says "מבטל…", then "בוטל";
   - the expense is back in the list without a refresh.
4. **Speed on the test address** (T001, T006):
   - I run `scripts/measure-speed.ts` and paste its table in the pull request;
   - each screen and each save is under 1 s for 9 of 10 tries, and none over 2 s.
5. **Speed in production** (release notes): open Today, Money (once released) and Profile three times each on your phone over mobile data, and save your profile's name once. Each takes under a second.

## Scenario 5 — Telling members apart (US4)

1. In Test House A, Members shows "Admin" and "Adult": the first word of each name.
2. With money: the month's list shows the payer's first name next to each avatar, so your expenses and Adult A's are told apart without opening any.
3. If two members share a first word: rename Adult A to "Admin B" in their profile. Both show their full names. Rename them back.
4. On a computer, hover over an avatar: the full name shows. On a phone, long-press it: the full name shows until you let go.

## Scenario 6 — Money's sections (US5, with money)

1. On a phone, open money. Under the title, the section bar shows the month, bills, income, tags and settings on one line, scrolling sideways, with the current one marked.
2. Tap **תשלומים קבועים**: Bills opens with it marked and scrolled into view.
3. On a computer, every section fits without scrolling.

## Undo everything

- Rename any member you renamed back.
- Locally, `npm run seed` restores the test houses.
