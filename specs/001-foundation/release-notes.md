# Foundation release notes (T039)

The last check before Foundation is called done: every quickstart scenario, the success criteria that can only be checked on the real thing, and then the `foundation` release switch.

Claude ran the checks that need no phone, no Google account and no password (section 1). The product owner runs the rest (section 2) and writes the result next to each one. Anything that fails becomes its own follow-up pull request; it's listed in section 3.

## Change log

- 2026-12-06: First version, with Claude's results (task T039).
- 2026-12-09: The product owner's results from the manual test rounds of 2026-12-08 and 2026-12-09; follow-up 3.1 done (#57); `foundation` turned on in production.

## What "release" means for Foundation

The `foundation` switch hides nothing today: Home, Profile and the other Foundation screens already show in production (product owner, 2026-12-02, see T028 in [tasks.md](tasks.md)). Turning it on is the record that the owner approved Foundation, and it keeps the switches table honest for later features. How to flip it: [release-switches runbook](../../docs/runbooks/release-switches.md).

Production address: the repository's homepage link on GitHub.

## 1. Checked by Claude (2026-12-06)

| Check | Covers | How | Result |
| --- | --- | --- | --- |
| Secret scan of the whole history | SC-009 | gitleaks 8.30.1 with the repository's `.gitleaks.toml` rules, over every branch and every pull request's commits (`git fetch` of `refs/pull/*`, then `gitleaks git --log-opts=--all`). 120 commits, 68 of them with their own changes (the other 52 are merges). | **Pass.** No leaks found. |
| Security headers on production | SC-010 (pre-check) | `curl -I` on production `/sign-in`. | **Pass.** Content-Security-Policy (with a per-request nonce), Strict-Transport-Security (2 years, subdomains), X-Content-Type-Options `nosniff`, X-Frame-Options `DENY`, Referrer-Policy, Permissions-Policy all present. The independent checker is still the owner's step (2.6). |
| Developer pages hidden in production | Scenario 5, AC-3.5, AC-7.5 | Opened `/dev/ui`, `/dev/error`, `/dev/session-expiry`, `/dev/anything/else` on production. | **Partly.** Each shows the app's translated "page not found" (הדף לא נמצא) and nothing of the gallery, but the answer's status code is **200, not 404**. Locally the same build answers 404, which is why the automated test passes. See 3.1. |
| Sign-in on production is Google only | Scenario 5, AC-7.5 | Read production `/sign-in`. | **Pass.** A Google button, no email or password field. |
| Signed-out visitors are sent to sign-in | Scenario 1 step 1 | Opened `/` and `/profile` on production signed out. | **Pass.** `/sign-in` and `/sign-in?next=%2Fprofile`. |
| Acceptance coverage | Scenario 9, SC-008 | `npm run check:ac` | **Pass.** 43 of 43 criteria named in automated tests; AC-6.4's email is the one listed manual-only exception. |
| Checks and preview arrive in time | SC-003 | Timings of the last two task pull requests (#51, #54). | **Pass.** All 15–16 checks finished about 9 minutes after the push; the Vercel preview link about 20 seconds after. Limit: 15 minutes. |
| Full CI on `main` | Tests (Scenarios 2, 3, 4) | GitHub Actions "CI" on `main` after each merge. | **Pass** for the merges of #53 and #54 (all jobs green). The merge of #55 was still running when this was written: the owner checks it in 2.1. |
| Nothing unfinished visible | SC-011 | Every page in `src/app` belongs to Foundation; `/dev` pages are hidden (above). | **Pass.** No other feature exists yet. |

## 2. Checked by the product owner

Write the date and **Pass** or what went wrong. Use a phone for anything on a phone.

The owner ran these in three rounds on 2026-12-08 and 2026-12-09, together with spec 002's checks, on the fixed test address (the `test` branch) rather than a pull request's preview link. The round checks are named in brackets (A1, H3…); what failed along the way and was fixed is in section 3.

### 2.1 CI on `main`

- [x] GitHub → Actions → "CI", filter by branch `main`: the newest run is green.
  - Result: 2026-12-09, **Pass** (checked by Claude): the runs for the merges of #73, #74 and #75 are all green.

### 2.2 Scenario 1 on the preview link: sign in, language, theme, sign out (SC-001)

On this pull request's preview link, on a phone, following [quickstart.md](quickstart.md) Scenario 1 (test password from your password manager).

- [x] From opening the link to the signed-in home screen takes under 30 seconds (SC-001).
- [x] Steps 1–7 of Scenario 1 behave as written.
  - Result: 2026-12-08, **Pass** (A1–A6), on the test address.

### 2.3 Scenario 3: the gallery (SC-002)

On the preview link, `/dev/ui`, on a phone. Hebrew and English, light and dark (4 combinations), and each of the 6 palettes.

- [x] No clipped, overlapping or wrongly mirrored element anywhere.
  - Result: 2026-12-08, **Pass** (A7). Typed names in the other language's direction were found later on Home and fixed in #73 (section 3.2).

### 2.4 Scenario 7: install (SC-007)

Using the preview link.

- [x] Installed on the owner's phone: Homi's name and icon; opens full screen.
  - Result: 2026-12-08, **Pass** on production (A8, second round). The first try was on the test address, where the phone was sent to Vercel's sign-in, because preview addresses are protected by Vercel Authentication. That's expected, not a bug. Only one phone was tried, so iPhone and Android weren't both checked.

### 2.5 Scenario 8: backup and restore (SC-005)

Production. The nightly backup's first scheduled run is tonight (it was merged 2026-12-06).

- [x] GitHub → Actions → "Backup" → Run workflow on `main`: green, and a new `.age` file appears in the Drive folder.
- [x] Following [restore-backup.md](../../docs/runbooks/restore-backup.md) with that copy, `npm run backup:verify` reports matching row counts (100% of records, copy under 24 hours old).
- [x] The failure-email rehearsal (AC-6.4) was done: a broken Drive credential made a run fail and GitHub emailed you.
  - Result: 2026-12-08, **Pass** (I1, I2). The failure email was rehearsed on #53 (ticked in its checklist, merged 2026-12-06).

### 2.6 Independent header check (SC-010)

- [x] Open [securityheaders.com](https://securityheaders.com), paste the production address, tick "Hide results", scan. No header listed under "Missing Headers".
  - Grade and result: 2026-12-09, **Pass** (H3): nothing under "Missing Headers".

### 2.7 Turn Foundation on

Only when everything above passes (or its failure has a follow-up pull request you're happy to ship after).

- [x] Follow the [release-switches runbook](../../docs/runbooks/release-switches.md) on `homi-prod` with `foundation` and `true`. One row back, `enabled_in_production` = `true`.
  - Date: 2026-12-09. **Foundation is released.**

## 3. Follow-ups

### 3.1 Developer pages answer 200 instead of 404 on production (done)

**Found:** 2026-12-06, section 1. **Fixed:** #57, merged 2026-12-07; production `/dev/ui` answers 404 (checked in spec 002's release notes, and by the owner on 2026-12-09, H2).

**What happens:** on Vercel, the request proxy's rewrite to the "page not found" page keeps status 200. Visitors see the right page and nothing is exposed; search engines and link checkers would treat the address as a real page. The local production build answers 404, so `tests/e2e/production/guards.spec.ts` doesn't catch it.

**Next step:** a small fix pull request that makes the proxy answer 404 on Vercel too, checked on production with `curl -I` after merge. Not a release blocker in Claude's view (the owner decides).

### 3.2 Names typed in the other language read in the wrong direction (done)

**Found:** 2026-12-08, by the owner: on the English screen, a Hebrew name on Home started at the wrong side and was cut on the wrong end.

**Fixed:** #73, merged 2026-12-08. Text people type (names, house names) keeps its own direction on either language's screen, and names inside sentences are kept apart from the words around them. Checked by the owner on the test address on 2026-12-09 (K2, K3).
