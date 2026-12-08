# Houses and members release notes (T018)

The last check before Houses and members goes live: the quickstart scenarios on a phone, the timed success criteria, and then the `houses` release switch.

Claude ran the checks that need no phone and no Google account (section 1). The product owner runs the rest (section 2) and writes the result next to each one. Anything that fails becomes its own follow-up pull request, listed in section 3.

## Change log

- 2026-12-08: First version, with Claude's results (task T018).

## What "release" means for Houses and members

Unlike `foundation`, the `houses` switch really hides something. While it's off, production behaves as spec 001 left it: someone signed in without a house sees spec 001's "no house" screen, and every new address (`/new-house`, `/setup/…`, `/join`, `/members`, `/settings/house`) says "page not found". Turning it on shows create-or-join, invites, members, house settings and deleting a house.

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

### 2.1 CI on `main`

- [ ] GitHub → Actions → "CI", filter by branch `main`: the newest run is green.
  - Result:

### 2.2 Production with the switch still off

On production, signed in with your own Google account, before anything else in this section.

- [ ] Home shows spec 001's screen, as it did before.
- [ ] Opening `/new-house` and `/members` directly shows "page not found".
  - Result:

### 2.3 Scenarios 1–5 on the preview link

This pull request's preview link, on a phone, following [quickstart.md](quickstart.md). Run them in Hebrew, then repeat Scenarios 1 and 2 in English (Profile → language).

- [ ] Scenario 1: create a house. Timed from signing in as the newcomer to the new house's home screen, skipping photos and members: under 2 minutes (SC-001).
- [ ] Scenario 2: join with a link. Timed from opening the link signed out to the house's home screen, sign-in included: under 1 minute (SC-002).
- [ ] Scenario 3: manage members.
- [ ] Scenario 4: settings and profile.
- [ ] Scenario 5: delete and restore.
- [ ] Scenarios 1 and 2 again in English: no Hebrew left on screen, layout reads left to right.
  - Times (SC-001, SC-002) and result:

### 2.4 Turn Houses and members on

Only when everything above passes (or its failure has a follow-up pull request you're happy to ship after).

- [ ] Add your own address to production's allowlist ([house-creators runbook](../../docs/runbooks/house-creators.md), on `homi-prod`). One row back.
- [ ] Follow the [release-switches runbook](../../docs/runbooks/release-switches.md) on `homi-prod` with `houses` and `true`. One row back, `enabled_in_production` = `true`.
- [ ] On production, refresh: create-or-join. Create your real house.
  - Date:

After this, invite your partner from Members. Inviting isn't a checkbox here because it can wait until after merge.

## 3. Follow-ups

None so far. The CI failure in section 1 was GitHub's machine, not Homi, and passed when re-run. If it happens again, making the database start more robust in CI becomes a follow-up here.
