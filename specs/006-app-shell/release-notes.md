# App shell release notes (T008)

The app frame, navigation, desktop layout and speed work of spec 006 have all been in production since their pull requests merged. Spec 006 has no release switch (research R13), so there's nothing to turn on: these notes close the spec.

## Change log

- 2026-12-18: First version (task T008), closed without speed measurements at the product owner's request.

## What's in production

- The frame around every members' screen: the menu on phones, the side navigation on laptops, and quick add (T002, T003).
- Wide layouts for home, members, profile, house settings and setup (T004), and money on the frame (T007, PR #82).
- Taps show at once that something is working (T005).
- Fewer trips to the database per request (T006) and the server in Dublin (`dub1`, T001, PR #87).

## Speed (AC-3.3, AC-3.4, SC-004)

The targets and how they're measured are written in [ui-ux.md](../../docs/product/ui-ux.md#speed-targets) (AC-3.4).

**Not measured for this release.** The product owner decided on 2026-12-18 to judge speed by using the app instead of recording numbers, so neither `npm run measure:speed`'s table nor the hand timing of quickstart Scenario 4 was taken. The script stays available for any later check (README, "Measuring speed"). If something feels slow, it becomes a follow-up in section 2.

## 1. Checked by Claude (2026-12-18)

| Check | How | Result |
| --- | --- | --- |
| Acceptance coverage | `npm run check:ac` on `main` (ad250ac) | **Pass.** 24 of 24 criteria named in automated tests; AC-3.3 and AC-3.4 are the declared manual-only exceptions. |
| CI on `main` | GitHub Actions on ad250ac | **Pass.** Every job green, including the production migration. |
| Region | `vercel.json` | `"regions": ["dub1"]` is on `main`. |

## 2. Follow-ups

None yet.
