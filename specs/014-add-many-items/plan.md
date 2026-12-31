# Implementation Plan: Add many shopping items at once

**Branch**: `014-add-many-items/spec` (planning); then each task or batch into `main` | **Date**: 2026-12-31 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/014-add-many-items/spec.md` (approved by the product owner 2026-12-31, with every "default assumed" point accepted).

**Status**: Approved by the product owner on 2026-12-31, including flagged points 1–6

## Summary

The add field becomes a box of lines with one Add button. The server reads the lines, finds each item's group and saves them all together, or none.

- **One new command, `addItems`, in the shopping module** (R1). It reads the quantities, because only the server knows which names the house has used (R2).
- **One transaction, a fixed handful of queries** however long the list is (R3). Other phones refresh once, not once per item.
- **Groups are remembered from the items already stored** (R4). No new table and no migration.
- **One new component in `@/ui`**, a text box with suggestions (R5), used in all three places.
- **No release switch** (R6): the visible change arrives whole, in one pull request.

Details: [research.md](research.md), [data-model.md](data-model.md), [contracts/shopping.md](contracts/shopping.md), [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node 24, SQL (Postgres 17 on Supabase)

**Primary Dependencies**: unchanged. **No new package.**

**Storage**: unchanged. **No migration.**

**Testing**: Vitest (reading lines; integration for the command and groups), Playwright (phone and desktop, he and en). Test names start with `014 AC-x.y`. Spec 005's browser tests that add with Enter change to the Add button.

**Target Platform**: as before: phones and computers, from 320 px wide

**Project Type**: web application (single Next.js app, modular monolith)

**Performance Goals**: 30 pasted items on the list within 2 seconds (SC-002)

**Constraints**: free tiers; `main` releasable after every merge

**Processor-time budget**: **0 calls a day by itself**: no job, polling, webhook or proxy work. Adding 30 items becomes 1 call instead of 30, and each open phone refreshes once.

**Scale/Scope**: up to 100 items per add. One command, one action, one component, three screens.

## Constitution Check

*GATE: passed before research, and checked again after the design.* (Constitution 3.1.0.)

| Principle | How this plan complies | Status |
| --- | --- | --- |
| I. Product documents | shopping.md already updated with the spec. The points below go into it or the spec once approved. | Pass |
| II. Module boundaries | All rules and queries stay in `shopping`; screens use its `index.ts`. | Pass |
| III. Data safety | Same tables, so soft delete, audit, house isolation and row-level security apply as today. Every query also filters by house. | Pass |
| IV. Every criterion tested | All 18 criteria get an automated test and a quickstart step. | Pass |
| V. Simplicity and zero cost | No package, table, migration or service. | Pass |
| VI. Mobile-first, Hebrew-first, one design system | The component goes in `@/ui` and its gallery; texts in he and en; logical layout. | Pass |
| VII. Reviewable by a human | Four small tasks, in the order below. | Pass |
| VIII. Public repository, production-ready | Earlier tasks change nothing half-finished on screen (R6). Input checked with Zod. No secrets. | Pass |

## Flagged for the owner

What the spec doesn't settle and this plan decides. Tell me if you want any of them otherwise.

1. **Old names with a number in them (a small change to AC-1.5).** Until now "2 pita bread" was saved as a name, so your house may have some. Followed to the letter, AC-1.5 would keep treating them as names. So when the rest of the line is also a name you've used ("pita bread"), the number is the quantity. "7 up" is still safe, unless you also have an item called "up". If "pita bread" was never used on its own, the old name still wins; adding it once without a number fixes that (R2).
2. **"1 kg tomatoes" needs a short list of weight and volume words** (kg, gram, liter, ק״ג, גרם, ליטר and the like), so its 1 isn't taken as the quantity. Other words aren't special: "2 packs of rice" becomes "packs of rice", quantity 2 (R2).
3. **Moving an item back to "Other" isn't remembered.** If the house ever gave the name a real group, the next add uses that one. This is what keeps a group from being forgotten (R4).
4. **If one name has two different real groups on two lists**, the most recently added item's group is used, even if the older one was changed later. Rare, and avoiding it needs a database change (R4).
5. **Items added together appear in alphabetical order** within their group, not in the order pasted. Homi stores only when an item was added, which is the same moment for all of them (R3).
6. **The suggestions open below the Add button**, so they never cover it (R5).

## Project Structure

### Documentation (this feature)

```text
specs/014-add-many-items/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md
├── contracts/shopping.md
├── checklists/requirements.md
└── tasks.md                   # /speckit-tasks, after approval
```

### Source Code

```text
src/lib/item-lines.ts (+ test)      # new: splits text into lines, reads name and quantity
src/modules/shopping/
├── known-items.ts                  # new: regular items and remembered groups, for many names
├── commands/addItems.ts            # new
├── commands/addItem.ts             # uses known-items for the group
├── commands/updateItem.ts          # a group also reaches a regular item under "Other"
├── queries/getCurrentTrip.ts       # same moment: by name
├── schemas.ts, errors.ts, index.ts
src/ui/components/SuggestingTextArea.tsx (+ gallery, test)      # new
src/app/(app)/(shell)/shopping/
├── lists/[id]/AddItemField.tsx, actions.ts, ListView.tsx
├── lists/[id]/shop/ShopView.tsx
└── add/QuickAddItem.tsx
messages/he.json, messages/en.json
tests/integration/shopping-add-many.test.ts                     # new
tests/e2e/shopping-add-many.spec.ts                             # new; and spec 005's shopping specs
```

**Structure Decision**: extend the shopping module and its shared add field; nothing new outside them except the component.

## Expected tasks

Detailed by `/speckit-tasks` after approval.

1. **Groups are remembered** (AC-2.4, AC-2.5): useful alone, on today's screens.
2. **`addItems`** with reading the lines: nothing visible yet.
3. **The component**, in the gallery only.
4. **The add field** on the three screens, with the texts and browser tests: the feature appears.

## Risks

| Risk | What we do |
| --- | --- |
| People used to Enter for one item | The button is right under the field and says what it will add; the change is in the pull request's test steps. |
| Two adults add overlapping lists at once | One waits for the other; one item per name (R3). Tested with two transactions. |
| Phone keyboards differ in how Enter and pasting behave | Tested on a laptop with pasted text; the real-phone check goes in `docs/pre-production-checks.md`. |

## Complexity Tracking

No deviation from the constitution to justify.
