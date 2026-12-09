# Houses and members release notes (T018)

The last check before Houses and members goes live: the quickstart scenarios on a phone, the timed success criteria, and then the `houses` release switch.

Claude ran the checks that need no phone and no Google account (section 1). The product owner runs the rest (section 2) and writes the result next to each one. Anything that fails becomes its own follow-up pull request, listed in section 3.

## Change log

- 2026-12-08: First version, with Claude's results (task T018).
- 2026-12-09: The product owner's results from the manual test rounds of 2026-12-08 and 2026-12-09, the fixes they led to (#72, #73, #74), what `/members` shows while the switch is off, and `houses` turned on in production.

## What "release" means for Houses and members

Unlike `foundation`, the `houses` switch really hides something. While it's off, production behaves as spec 001 left it: someone signed in without a house sees spec 001's "no house" screen, and the new addresses (`/new-house`, `/setup/…`, `/join`, `/members`, `/settings/house`) show nothing new. Most say "page not found". The members-only ones (`/setup/…`, `/members`, `/settings/house`) first send someone without a house to that same "no house" screen, and with the switch off nobody on production can have a house. Turning it on shows create-or-join, invites, members, house settings and deleting a house.

Creating a house also needs the person's address on production's allowlist ([house-creators runbook](../../docs/runbooks/house-creators.md)). Joining doesn't: an invite link is enough.

Production address: the repository's homepage link on GitHub.

## 1. Checked by Claude (2026-12-08)

| Check | Covers | How | Result |
| --- | --- | --- | --- |
| Acceptance coverage | SC-007 (automated part) | `npm run check:ac` | **Pass.** 41 of 41 criteria named in automated tests, no exceptions. Spec 001 is still 43 of 43. |
| Isolation, roles, never without an admin, history kept, photo size | SC-003, SC-004, SC-005, SC-006, SC-008 | Covered by the tests named `002 AC-6.x`, `002 AC-3.x`, `002 AC-5.x` and `002 AC-4.4` (photos under 300 KB, checked in the bucket and on the phone), all part of the coverage count above. | **Pass** (CI on `main` is green, next row). |
| Full CI on `main` | Every automated test | GitHub Actions "CI" on `main`. | **Pass** for the merges of #66 and #67. The merge of #68 **failed before any test ran**: GitHub's machine already had something on the database's port, so the local database couldn't start (`address already in use`). Every other job passed. Claude re-ran that job on 2026-12-08 and it **passed**, so the merge of #68 is green. |
| Database changes reached production | Release | GitHub Actions "Migrate production" after each merge. | **Pass.** The run for the merge of #68 succeeded, so all of spec 002's migrations (0006–0011) are in production, including the `houses` switch row, which starts off. |
| Signed-out visitors on production | Scenario 2 step 2 | Opened every new address on production signed out. | **Pass.** Each one goes to `/sign-in` and remembers where you were going (for example `/sign-in?next=%2Fjoin%2F…`), so an invite link opened signed out comes back to the invite after sign-in. |
| Developer pages hidden | Spec 001 follow-up 3.1 | Opened `/dev/ui` on production. | **Pass.** 404 (the fix from #57 holds). |
| Production with the switch off, signed in | Release | Needs a signed-in Google account on production. | **Not checked by Claude.** Production sign-in is Google only, so this is the owner's step 2.2. |

## 2. Checked by the product owner

Write the date and **Pass** or what went wrong. Use a phone for anything on a phone. Test logins and their roles are in the README; the test password is in your password manager.

The owner ran these in three rounds on 2026-12-08 and 2026-12-09, together with spec 001's checks, on the fixed test address (the `test` branch) rather than a pull request's preview link. The round checks are named in brackets (B2, D1…); what failed along the way and was fixed is in section 3.

### 2.1 CI on `main`

- [x] GitHub → Actions → "CI", filter by branch `main`: the newest run is green.
  - Result: 2026-12-09, **Pass** (checked by Claude): the runs for the merges of #73, #74 and #75 are all green.

### 2.2 Production with the switch still off

On production, signed in with your own Google account, before anything else in this section.

- [x] Home shows spec 001's screen, as it did before.
- [x] Opening `/new-house` directly shows "page not found"; `/members` shows spec 001's "no house" screen.
  - Result: 2026-12-09, **Pass** (H1, H2). `/members` showing the "no house" screen instead of "page not found" was first marked as failed; it's the expected behaviour (see "What release means" above), and the owner is fine with it. That screen shows only "You're not part of a house yet" and sign out while the switch is off.

### 2.3 Scenarios 1–5 on the preview link

This pull request's preview link, on a phone, following [quickstart.md](quickstart.md). Run them in Hebrew, then repeat Scenarios 1 and 2 in English (Profile → language).

- [x] Scenario 1: create a house. Timed from signing in as the newcomer to the new house's home screen, skipping photos and members: under 2 minutes (SC-001).
- [x] Scenario 2: join with a link. Timed from opening the link signed out to the house's home screen, sign-in included: under 1 minute (SC-002).
- [x] Scenario 3: manage members.
- [x] Scenario 4: settings and profile.
- [x] Scenario 5: delete and restore.
- [x] Scenarios 1 and 2 again in English: no Hebrew left on screen, layout reads left to right.
  - Times (SC-001, SC-002) and result: 2026-12-09, **Pass**. Both timings were under their limits (B2, C3; exact times not written down). Scenario 1 is B1–B6, Scenario 2 C1–C6, Scenario 3 D1–D7, Scenario 4 E1–E3, Scenario 5 F1–F4, and English G1, with no Hebrew wording to change (G2). Three checks failed on the first try and passed after the fixes in section 3: the invite link's address (D1), a used or cancelled link (C4, D1b) and typed names in English (found during G1).

### 2.4 Turn Houses and members on

Only when everything above passes (or its failure has a follow-up pull request you're happy to ship after).

- [x] Add your own address to production's allowlist ([house-creators runbook](../../docs/runbooks/house-creators.md), on `homi-prod`). One row back.
- [x] Follow the [release-switches runbook](../../docs/runbooks/release-switches.md) on `homi-prod` with `houses` and `true`. One row back, `enabled_in_production` = `true`.
- [x] On production, refresh: create-or-join. Create your real house.
  - Date: 2026-12-09. **Houses and members is released.**

After this, invite your partner from Members. Inviting isn't a checkbox here because it can wait until after merge.

## 3. Follow-ups

The CI failure in section 1 was GitHub's machine, not Homi, and passed when re-run. If it happens again, making the database start more robust in CI becomes a follow-up here.

### 3.1 Invite links pointed at a one-off address (done)

**Found:** 2026-12-08 (D1). An invite link made on the fixed test address pointed at that deployment's own one-off address. Opening it on a phone asked for a Vercel sign-in, and the link stopped matching the test address after the next deployment.

**Fixed:** #72, merged 2026-12-08. Links and Google's return address use the branch's fixed address on previews. Checked by the owner on 2026-12-09: the link starts with the test address (K4).

### 3.2 Names typed in the other language read in the wrong direction (done)

**Found:** 2026-12-08, by the owner, on the English screen (Home, then Members). Fixed in #73; see spec 001's release notes, 3.2. Checked by the owner on 2026-12-09 (K2, K3).

### 3.3 Manual testing left the test logins in the wrong houses (done)

**Found:** 2026-12-08. The C4 and D1b checks couldn't show "This invite link no longer works": after earlier steps, Newcomer was already in a house, so the app answered "already in a house" or sent them elsewhere. The next "Migrate test" run also failed: putting the seed's members back clashed with the houses the logins had joined by hand.

**Fixed:** #74, merged 2026-12-08. The seed first takes its logins out of houses they joined by hand (and deletes a house only they were in), then puts the documented start back. Checked by the owner on 2026-12-09: Test House A is back to Admin A, Adult A and Kid A (K1), and a cancelled link opened as Newcomer says it no longer works (K5).

