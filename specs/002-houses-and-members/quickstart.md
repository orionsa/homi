# Quickstart: validating Houses and members

How to prove this feature works, on a preview link (or locally with `npm run setup:local` and `npm run dev`). Each scenario lists the acceptance criteria it covers. Test logins are in the README (names and roles only); the password is the `TEST_USER_PASSWORD` setting.

Logins used here:
- **Newcomer**: `nohouse@example.com`, no house, on the test allowlist.
- **Not allowed**: `notallowed@example.com`, no house, not on the list.
- Spec 001's **Admin A**, **Adult A** (Test House A, with Kid A) and **Admin B** (Test House B).

For the invite scenarios, use a second browser or a private window for the second person.

## Automated checks

```bash
npm run check
```

```bash
npm run test:integration
```

```bash
npm run test:e2e
```

**Expect:** all pass. `npm run check:ac` reports spec 002's criteria as covered for every ticked task (research R13).

## Scenario 1: create a house (AC-1.1–1.10)

1. Sign in as **Newcomer**. **Expect:** "Create a house" and "Join a house", in Hebrew, and nothing else is reachable (try `/profile`: back here).
2. Create a house: type a name, pick an emoji, pick the rose palette. **Expect:** the screen turns rose as you pick it.
3. On "you", keep the prefilled name, Skip. On "members", Skip. **Expect:** the home screen of the new house, you as admin, a checklist card with "you" and "members".
4. Open "members" from the card, choose Done. **Expect:** it leaves the card; "you" stays.
5. Open `/new-house` directly. **Expect:** back to the home screen.
6. Sign out; sign in as **Not allowed**. **Expect:** only "Join a house". `/new-house` shows "page not found".

Undo: delete the house (Scenario 5) or reset local data (`npm run db:reset`).

## Scenario 2: join with a link (AC-2.1–2.7, AC-3.1)

1. As **Admin A**, Members → create an invite link → Copy link.
2. In the second browser, open the link signed out. **Expect:** sign-in, then back to the invite. Sign in as **Not allowed**. **Expect:** Test House A, its emoji, Admin A's name, Join / Not now.
3. Join, skip "you". **Expect:** Test House A's home screen; Members lists you as adult.
4. Open the same link again in another private window as **Newcomer**. **Expect:** "This invite link no longer works. Ask for a new one."
5. As **Admin A**, create a link and open it as **Adult A**. **Expect:** the one-house message; still in Test House A.
6. As **Newcomer** (if still without a house), choose "Join a house", paste a link. **Expect:** the same invite screen.

Undo: `npm run db:reset` locally; on the preview, Admin A removes the joined member.

## Scenario 3: manage members (AC-3.2–3.9)

1. As **Admin A**, create an invite and cancel it from pending invites. **Expect:** the link shows the "no longer works" message.
2. Add a kid with a birth date and a photo. Edit the kid's colour. **Expect:** both show in Members.
3. Make **Adult A** admin; as Adult A, refresh. **Expect:** admin controls appear without signing out. Make them adult again.
4. As **Admin A**, the only admin, open Profile → Leave house. **Expect:** "make another adult admin first". (Your own row in Members opens your profile: nobody changes their own role.)
5. Remove the kid. **Expect:** gone from Members.
6. As **Adult A**, Profile → Leave house. **Expect:** the create-or-join screen.

## Scenario 4: settings and profile (AC-4.1–4.5)

1. As **Adult A** (rejoin with a new link if you left), change the house name, emoji, cover photo and palette. **Expect:** Admin A sees them after a refresh.
2. Change your own name, photo and colour. **Expect:** Members shows them.
3. Try to open Kid A's page as Adult A. **Expect:** "page not found".

## Scenario 5: delete and restore (AC-5.1–5.6)

1. As **Admin B**, House settings → Delete house. **Expect:** the button is disabled until you type "Test House B" exactly.
2. Delete. **Expect:** the create-or-join screen, with "Restore Test House B".
3. Restore. **Expect:** Test House B's home screen as before.
4. As **Adult A**, House settings. **Expect:** no "Delete house".

## Scenario 6: isolation and roles (AC-6.1–6.4, SC-003, SC-004)

Automated only: the integration and database tests named `002 AC-6.x`. Check that they run in CI's `db-and-integration` job.

## Release (owner)

1. Add your own email to production's allowlist ([house-creators runbook](../../docs/runbooks/house-creators.md), written in the tasks).
2. Run Scenarios 1–5 on the preview link on a phone, in Hebrew and English.
3. Turn on the `houses` switch ([release-switches runbook](../../docs/runbooks/release-switches.md)), create your real house in production, and invite your partner.
