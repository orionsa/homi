# Implementation Plan: Tasks, events and calendar

**Branch**: `007-tasks-events/plan`, stacked on `007-tasks-events/spec` (PR #114) until that merges; then each task on `007-tasks-events/<task-id>` into `main` | **Date**: 2026-12-14 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/007-tasks-events/spec.md` (PR #114, waiting for the product owner's approval)

## Summary

Move the household's jobs and appointments from WhatsApp and phone-calendar placeholders into Homi. This spec adds:
- tasks (to-dos and appointments) with one owner and a clear status;
- the open pool and "I'll take it";
- asking someone, with Accept and Decline on the task and "Waiting for my answer";
- events with participants and guests;
- a week and month calendar in members' colours;
- comments and photos;
- "Did this cost anything?" into money;
- repeating tasks with rotation.

**How:** a new `tasks` module and schema, on the rules of specs 001–003 and the app frame of spec 006.

- **One table of rules for statuses.** A small pure function says which action is allowed from which status, and the database checks that status and assignee always agree (R2). Two phones acting at once can't both win: the row is locked, and status actions send the status the person saw (R3).
- **Repeating tasks are real tasks.** Each occurrence is a row of its own, made up to 60 days ahead when the series is saved and by a daily job. The calendar works out later dates from the same rule, so a weekly task doesn't seem to stop after two months (R5).
- **Money stays the only place amounts live.** "Yes" opens money's own expense form prefilled; the task shows its expense as it is now in money, as shopping does (R9).
- **Photos reuse the existing private bucket**, with two new kinds of path that only the house can read (R8).
- **Behind a new `tasks` release switch** covering tasks, the calendar and events (R11).

No new dependency and no new service. The calendar is drawn with two new components of our own (R7).

Decisions and their reasons: [research.md](research.md). Tables and rules: [data-model.md](data-model.md). Addresses: [contracts/routes.md](contracts/routes.md). Module functions: [contracts/tasks-module.md](contracts/tasks-module.md). Manual validation: [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node 24, SQL (Postgres 17 on Supabase): unchanged

**Primary Dependencies**: unchanged. Next.js 16, React 19, Kysely + `postgres`, @supabase/ssr + supabase-js 2.119 (storage), next-intl 4, Tailwind 4 + shadcn/ui, Zod 4. No new packages.

**Storage**: Supabase Postgres, new schema `tasks` (10 household tables); two policies on `storage.objects` for the existing `photos` bucket; one Supabase Cron job; one new optional argument on `finance.createExpense`, no finance table changes

**Testing**: Vitest (unit, integration), pgTAP, Playwright (phone profiles × he/en; the calendar also at desktop size). Test names start with `007 AC-x.y` (decision #54).

**Target Platform**: phones first (iOS Safari 17+, Android Chrome), installed or in the browser; computers through spec 006's frame

**Project Type**: web application (single Next.js app, modular monolith)

**Performance Goals**:
- SC-001: a to-do from "+" in under 10 seconds.
- Tasks and the calendar open smoothly on a phone with 500 tasks in the house.
- The menu's waiting count adds one indexed query per page.

**Constraints**:
- times in UTC, read in the house's time zone; dates for to-dos and all-day events;
- backward-compatible migrations;
- `main` releasable after every merge;
- free tiers (photos under 300 KB, 1 GB storage in all).

**Scale/Scope**: 2–3 houses; per house a few dozen open tasks, a few hundred done, a handful of series and events. About 12 new screens, 10 new tables, 4 new components.

## Constitution Check

*GATE: must pass before Phase 0 research. Re-checked after Phase 1 design.* (Constitution 3.0.0.)

| Principle | How this plan complies | Status |
| --- | --- | --- |
| I. Product documents are the source of truth | Behaviour traces to [tasks.md](../../docs/product/tasks.md) and [events.md](../../docs/product/events.md) as amended by spec 007 (PR #114). Points the spec leaves open are flagged below, not decided silently. | Pass |
| II. Module boundaries | Everything is in `src/modules/tasks` and the `tasks` schema, events included (architecture.md's module table). Tasks calls identity's public functions. Money is joined in the app layer: the expense form asks tasks for the task and finance for the category; finance never imports tasks (R9). The remove and leave actions call `tasks.releaseMemberTasks` before identity, as for money (R10). | Pass |
| III. Data safety | Every table through `enable_household_table`; soft delete with "Undo" and "Deleted"; composite keys inside the house; times in UTC read in the house's zone; status and assignee checked by the database (R2); row locks for actions at the same moment (R3). | Pass |
| IV. Every acceptance criterion tested | All 61 criteria map to tests named `007 AC-x.y` and to quickstart steps. Isolation tests for every new table and for the new photo paths; role tests for every command; SC-004 proved by the occurrence rule's unit tests. | Pass |
| V. Simplicity and zero cost | No new package or service. Our own calendar components and repeat rule instead of libraries (R5, R7). No reminder or renewal columns until their specs need them (R1). | Pass |
| VI. Mobile-first, Hebrew-first, one design system | Four new components in `@/ui`, each in the gallery. Start/end layout; the week view is a list on phones and seven columns from 1024 px; e2e at phone size in both languages, the calendar also at desktop size. | Pass |
| VII. Reviewable by a human | One task per pull request, or a batch when you call `/batch-tasks` (constitution 3.0.0); you test and merge each. | Pass |
| VIII. Public repository, production-ready | The `tasks` switch hides every page, menu entry and quick-add kind in production. Photo paths are readable only by the house. Seed data is made up. No new secrets. | Pass |

**Post-design re-check (after Phase 1):** Pass. Complexity Tracking is empty.

## Flagged for the owner

Points the spec doesn't settle, which this plan decides. Tell me if you want any of them otherwise.

1. **Repeating tasks further ahead than 60 days** (R5). Occurrences are real tasks up to 60 days ahead. Beyond that, the calendar shows the later dates faded, marked as repeating; tapping one opens the series' next real occurrence, where the rule is shown. They aren't in the task lists until they're made.
2. **"From now on" with new days** (R5). If you change the days of a repeating task "from now on", an occurrence you had changed "just this one" stays as it is, even on a day the new rule doesn't have. You can delete it by hand.
3. **A task done twice** (R9). If a task is marked done, then "Not done after all", then done again, Homi asks "Did this cost anything?" again. If you answer Yes both times, the task shows both expenses.
4. **Photo size** (R8). Photos on tasks and events are shrunk to 1600 px on the longest side, like the house's cover photo, so a photo of a broken part stays readable. Members' photos stay at 512 px.
5. **The week on a phone** (R7). Seven columns would be about 50 px each on a phone, too narrow to read. So on a phone the week is a list of the seven days, each with its bars, to-dos and timed items in time order. On a computer it's seven columns side by side.
6. **Technical, for your information:**
   - **The architecture's sketch changes a little** (R1). There are no reminder columns until notifications, no renewal columns until documents, and rotation is a table of its own. `task_files` becomes `task_photos`. docs/architecture/data-model.md is updated in this PR.
   - **One new daily job**, `tasks-occurrences`, set up like the income job; nothing for you to do.

## Project Structure

### Documentation (this feature)

```text
specs/007-tasks-events/
├── spec.md
├── plan.md                 # this file
├── research.md             # R1–R12
├── data-model.md           # tasks schema, storage, finance change
├── quickstart.md           # validation scenarios
├── contracts/
│   ├── routes.md
│   └── tasks-module.md
├── checklists/requirements.md
└── tasks.md                # /speckit-tasks
```

### Source Code (repository root)

New or changed in this spec:

```text
supabase/
├── migrations/0017_tasks.sql            # schema, tables, rules, `tasks` switch
├── migrations/0018_tasks_photos.sql     # photo tables, path functions, storage policies
├── migrations/0019_tasks_occurrences_job.sql  # daily cron.schedule
└── tests/tasks.test.sql                 # pgTAP: every rule in data-model.md

scripts/seed.ts (+ seed-tasks.ts)        # House A's tasks, events, series (R12)

src/
├── app/
│   ├── (app)/(shell)/tasks/             # tabs, new, [id], [id]/edit, deleted, calendar
│   ├── (app)/(shell)/events/            # list, new, [id], [id]/edit, deleted
│   ├── (app)/(shell)/navigation.ts      # Tasks (with count), Events; "Task", "Event" kinds
│   ├── (app)/(shell)/layout.tsx         # countWaitingForMe when `tasks` is released
│   ├── (app)/(shell)/money/expenses/    # new?task= prefill; [id] "came from: task"
│   ├── (app)/(shell)/members/actions.ts, profile/actions.ts  # releaseMemberTasks
│   └── removal-callers.test.ts          # checks releaseMemberTasks too
├── lib/
│   ├── release.ts                       # FEATURES += "tasks"
│   ├── photos/paths.ts                  # tasks and events path shapes, 1600 px
│   └── jobs/registry.ts, tasksOccurrences.ts
├── modules/tasks/
│   ├── index.ts                         # contract: contracts/tasks-module.md
│   ├── rules/status.ts, occurrences.ts, calendar-layout.ts
│   ├── commands/, queries/
│   ├── errors.ts, schemas.ts, current.ts
├── modules/finance/commands/createExpense.ts   # optional { source: "task", sourceId }
└── ui/components/
    └── TaskRow, CalendarWeek, CalendarMonth, PhotoGrid

messages/he.json, en.json                # tasks, events, calendar

tests/
├── integration/tasks-*.test.ts, events-*.test.ts, isolation.test.ts (+ tasks)
└── e2e/tasks-*.spec.ts, events-*.spec.ts, calendar.spec.ts

docs/
├── architecture/data-model.md           # tasks section, change log (this PR)
├── architecture/architecture.md         # jobs table, files, change log (this PR)
└── architecture/decisions.md            # #73–#77 (this PR)
```

**Structure Decision**: unchanged from spec 001. This spec adds the `tasks` module (its first code), four components in `src/ui`, and two storage policies.

## Build order (input for `/speckit-tasks`)

Each step is one or more task pull requests into `main` (or a batch, when you call `/batch-tasks`). Steps 1–2 have no screens. Screens start at step 3, behind `tasks`.

1. **Database and rules** (data-model.md, R1–R4): migration 0017, pgTAP for every rule, regenerated types, `tasks` in `FEATURES`; `rules/status.ts` with its full table of tests; `releaseMemberTasks` in the remove and leave actions.
2. **Components** (R7): `TaskRow`, `CalendarWeek`, `CalendarMonth`, `PhotoGrid` in the gallery; `rules/calendar-layout.ts` with unit tests.
3. **US1, to-dos and the open pool:** create, take, mark done, not done, cancel, delete and restore; `/tasks` with "My tasks", "Open pool", "Done"; quick add from "+"; the menu entry; isolation tests for `tasks` and `task_for_whom`.
4. **US2, asking and answering:** assign, accept, decline, reassign, "Waiting for my answer", the menu count, the "at the same moment" tests.
5. **US3, appointments:** times in the house's zone, type changes.
6. **US4, lists and filters:** "All tasks", filters, order, "Done" filters.
7. **US6, events:** events, participants, guests, linked tasks, Events in the menu and "+".
8. **US5, the calendar:** week and month, colours, bars, "+N more".
9. **US8, "Did this cost anything?":** the dialog, money's prefilled form, `createExpense`'s source argument, the links both ways.
10. **US7, comments and photos:** migration 0018, comments, photos with the 10 limit, AC-7.5 tests.
11. **US9, repeating tasks and rotation:** `rules/occurrences.ts` with SC-004's tests, series, acceptances, rotation, "just this one" / "from now on", the job (migration 0019), later dates on the calendar.
12. **US10 sweep:** role and isolation tests over every command and table (SC-005, SC-006), the audit test, the production-mode test for the switch, the seed's full House A data.
13. **Release:** you run the quickstart and turn on `tasks` when you're ready; release notes like shopping's.

Events (step 7) come before the calendar (step 8) so the calendar is built once with everything it shows.

## Owner actions (things only you can do)

| When | What | Guide |
| --- | --- | --- |
| This PR | Approve the plan, including flagged points 1–5. Merge #114 (the spec) first: this PR is stacked on it. | This PR |
| Each task or batch | Run its "How to test" on the preview and merge. | The pull request |
| Step 13 | Run the quickstart on two phones, then turn on `tasks` in production. | quickstart.md, release-switches runbook |

## Risks

| Risk | Mitigation |
| --- | --- |
| A task ends up in no list, or two | Status and assignee checked by the database; one rule table; SC-003's test over the seeded data (R2). |
| Two people take or answer the same task at once | Row lock and the seen status; parallel-transaction integration tests (R3). |
| A repeating task lands on the wrong day around summer time | Dates worked out in the house's zone by one pure function, with tests on the changeover days (R5, SC-004). |
| The daily job runs twice or late | A unique index per series and date; it fills any gap on its next run (R5). |
| Another house sees a task photo | The bucket's new policies use the same membership check; an isolation test reads House A's photo as House B and signed out (R8, AC-7.5). |
| A task's expense and money disagree | The task reads the expense from money each time; nothing is copied (R9). |
| A removed member keeps tasks nobody else sees | `releaseMemberTasks` in the same transaction as the removal, with a check that every caller does it (R10). |
| The calendar is slow with many items | One query per range with indexes; the layout is a pure function tested with a busy month (R6, R7). |

## Complexity Tracking

No constitution violations. Nothing to justify.
