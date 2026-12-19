# Implementation Plan: Documents and renewals

**Branch**: `claude/ecstatic-carson-npjvt5` (planning; this session's branch); then each task or batch into `main` | **Date**: 2026-12-19 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/010-documents-renewals/spec.md` (approved and merged 2026-12-19, PR #145). This plan takes the spec's "default assumed" points as accepted with that merge.

## Summary

The house gets a place for everything that expires, and each expiry becomes a task early enough. This spec adds:
- **Documents:** name, type, whose it is (a member or a car), expiry date, notes, one file (a PDF up to 3 MB, or a photo), and a link to a recurring bill;
- **ID documents** that never hold a file;
- **a renewal task** in the open pool, a set number of days before the expiry date (30 unless changed);
- **"Renewal coming up"** to every adult, with "Remind me tomorrow" and "Remind me in a week";
- **"Renewed until?"** when the task is done, so the next renewal comes on its own;
- **Renewals on Today.**

**How:**

- **A new `documents` module and schema** (research R1): one table of documents, and one of snoozes. Constitution II already names the module.
- **Renewal tasks are ordinary tasks** (R3). Tasks gains two columns (which document, which words go before the title) and a few functions documents call: create, keep in step, finish, cancel, read. Everything else is spec 007's: taking, assigning, reminders, the 2-day alert, comments.
- **A document never waits to be told what happened to its task** (R2). It remembers which expiry date its task was made for, and reads the task's state when it's shown. So a renewal can't be created twice, and whatever happens to the task (done from a notification, cancelled, deleted), the document shows it. Tasks doesn't need to know documents exist.
- **One hourly job** (R4): from 09:00 house time it creates the renewal tasks whose window has started, and sends the snoozes that are due. A document saved inside its window gets its task at once.
- **"Renewal coming up" is a new notification type** sent by documents through spec 008's queue (R5). Its two snooze buttons work from the phone and from the list, like "Paid" (R6). A snooze is a row that the job turns into a new notification for that one person, at 09:00, if nobody has taken the task.
- **Files in their own private bucket** (R7): 3 MB, PDF, WebP or JPEG; photos made smaller on the phone as task photos are. A file can be read only while it's a live document's current file, through Homi's own address.
- **The bill link is a plain id** (R8). Finance gains one small read, `getBillLinks`. A bill that ends or is deleted just stops showing, and comes back if it's restored.
- **Behind a new `documents` release switch**, which also needs `tasks` (R11).

Decisions and their reasons: [research.md](research.md). Tables: [data-model.md](data-model.md). Addresses: [contracts/routes.md](contracts/routes.md). Module functions: [contracts/documents-module.md](contracts/documents-module.md). Manual tour: [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node 24, SQL (Postgres 17 on Supabase)

**Primary Dependencies**: unchanged: Next.js 16, React 19, Kysely + `postgres`, @supabase/ssr, next-intl 4, Tailwind 4 + shadcn/ui, Zod 4, `web-push`. **No new package.** Photos reuse spec 002's `resize.ts`; PDFs are checked by their first bytes.

**Storage**:
- Supabase Postgres:
  - `documents`: a new schema with two household tables;
  - `tasks`: two columns;
  - `notifications`: one type and two buttons;
  - `platform`: one release switch.
- Supabase Storage: a new private bucket, `documents`.
- Migrations 0035–0038.

**Testing**: Vitest (unit, integration), pgTAP (checks, policies, storage rules), Playwright (phone profiles × he/en, and desktop for Documents and Today), and a production-mode release-gate test. Test names start with `010 AC-x.y`.

**Target Platform**: as before: phones (installed app or browser) and computers, from 360 px wide.

**Project Type**: web application (single Next.js app, modular monolith)

**Performance Goals**:
- SC-004: Documents opens and saves within the speed targets: two indexed queries per screen, for tens of documents;
- SC-001: every renewal task created on the first day of its window, from 09:00 house time, at most an hour late.

**Constraints**:
- free tiers: files count against the 1 GB storage shared with photos (R7);
- no new service or package;
- no secret in the repository;
- backward-compatible migrations;
- `main` releasable after every merge.

**Scale/Scope**: 2–3 houses, tens of documents each, a few renewals a month. The scope is:
- 5 new screens (the list, a document, the form for new and edit, deleted documents) and 1 file route;
- 2 new `@/ui` components;
- changes to the task page, task lists, Today, a bill's page, notifications and personal settings;
- 2 tables, 2 task columns, 1 notification type, 1 bucket, 1 job.

## Constitution Check

*GATE: must pass before Phase 0 research. Re-checked after Phase 1 design.* (Constitution 3.0.0.)

| Principle | How this plan complies | Status |
| --- | --- | --- |
| I. Product documents are the source of truth | Behaviour traces to documents.md, tasks.md, notifications.md, ui-ux.md and privacy.md. This PR writes the spec's accepted defaults and the owner's two answers into documents.md, notifications.md, ui-ux.md, privacy.md and tasks.md, each with a change-log line. Points the spec leaves open are flagged below. | Pass |
| II. Module boundaries | Everything new is in `src/modules/documents` and its schema. Documents call tasks (`createRenewalTask` and four more), finance (`listBills`, `getBillLinks`), identity (`listAdults`) and notifications (`enqueue`) through their index files, in one transaction. Tasks never call documents: documents read their task's state instead (R2), so there's no circular import. Tasks' one link to documents is a plain id and the type name in its withdraw lists. Screens that combine modules (the task page, Today, a bill's page, the notification buttons) compose public functions in the app layer. | Pass |
| III. Data safety | Both tables are household tables with RLS, audit and soft-delete columns. Snoozes also have an own-member policy. Deleting a document is a soft delete. Files are only added; erasure is the one path that removes documents and files for good (R10). Dates are in the house's calendar; 09:00 is house time. | Pass |
| IV. Every acceptance criterion tested | All 55 criteria map to tests named `010 AC-x.y` and to quickstart steps. Isolation tests cover both tables and the bucket. pgTAP proves an ID document can't hold a file, by any route. Snoozes and the job are tested with a fixed clock. No real-phone check: the camera roll and opening a PDF on a phone go in `docs/pre-production-checks.md` in the form's task, tested on a laptop by choosing a file. | Pass |
| V. Simplicity and zero cost | No package, no service. One job (hourly) instead of two. No stored renewal status to keep in step. The bucket is free within the 1 GB plan. | Pass |
| VI. Mobile-first, Hebrew-first, one design system | Screens use `@/ui` (`Chip`, `BottomSheet`, `Input` for dates, `Columns`, `EmptyState`, `Dialog`). Two components are added to `@/ui` and the gallery: `DocumentRow` (a document in a list) and `FileRow` (a file with Open, Replace, Remove). Every text is in he and en, including the words before a renewal's title, shown in each person's language. | Pass |
| VII. Reviewable by a human | One task per pull request, or a batch when you call `/batch-tasks`. You test and merge each. | Pass |
| VIII. Public repository, production-ready | The `documents` switch keeps production as it is now. The seed uses made-up names and tiny generated files, no ID numbers. Files are served only through Homi with the person's session, PDFs sandboxed. The service role is used only by the job and the erasure path, and the privileged-key check lists both. | Pass |

**Post-design re-check (after Phase 1):** Pass. Complexity Tracking is empty.

## Flagged for the owner

Points the spec doesn't settle, which this plan decides. Tell me if you want any of them otherwise.

1. **Renewal tasks are created from 09:00 house time** on the window's first day, not at midnight (R4). So "Renewal coming up" doesn't buzz anyone at night. A document saved inside its window still gets its task at once.
2. **The adult who saves a document already inside its window doesn't get "Renewal coming up" themselves** (R5). It's spec 008's rule: nobody is notified about their own action. Everyone else does. From the job, everyone gets it.
3. **A renewal task's title is the document's name.** The words before it ("Renew:", "Car test:", "Warranty ends:") show in each person's own language (R3). Renaming the document renames its open task.
4. **Editing a renewal task's title or due date in the task form works, but the document's next save sets them back** to the document's name and expiry date (R3). The document is the one place to change the date.
5. **Files aren't in the nightly backup**, as photos aren't (decision #57, R7). The documents themselves (names, dates, notes) are. Keep your own copy of an important policy PDF.
6. **A replaced or removed file can't be opened any more**, by anyone, not just hidden (R7). It stays stored until an account is erased. The same holds for a file dropped when a document becomes an ID document.
7. **A new snooze replaces your earlier one for the same renewal** (R6). "Tomorrow" after "in a week" means tomorrow.
8. **"Not done after all" on a renewal after a new date was entered** sends the task back as spec 007 does. The document keeps the new date, and its page still shows the task until it's done or cancelled.
9. **The `documents-renewals` job is hourly**, not daily as the architecture sketched (R4). docs/architecture is updated in this PR.

## Project Structure

### Documentation (this feature)

```text
specs/010-documents-renewals/
├── spec.md
├── plan.md                    # this file
├── research.md                # R1–R13
├── data-model.md              # documents, renewal_snoozes, task columns, the type, the bucket
├── quickstart.md              # the manual tour
├── contracts/
│   ├── routes.md
│   └── documents-module.md
├── checklists/requirements.md
└── tasks.md                   # /speckit-tasks
```

### Source Code (repository root)

New or changed in this spec:

```text
supabase/
├── migrations/0035_documents.sql              # schema, tables, checks, policies, bucket, switch
├── migrations/0036_tasks_renewals.sql         # renewal_document_id, renewal_kind
├── migrations/0037_renewal_notification.sql   # is_type, actions check
├── migrations/0038_documents_renewals_job.sql # cron.schedule
└── tests/documents.test.sql                   # pgTAP: checks, policies, storage rules

scripts/seed-documents.ts                      # House A in every state, House B one (R13)
scripts/measure-speed.ts                       # + Documents

src/
├── lib/release-switches.ts                    # FEATURES += "documents"
├── lib/document-files/paths.ts, storage.ts    # the bucket: paths, checks, upload, read (+ tests)
├── lib/jobs/documentsRenewals.ts, registry.ts # the job
├── modules/documents/                         # new: contract in contracts/documents-module.md
│   ├── index.ts, schemas.ts, errors.ts, current.ts
│   ├── rules/renewal-state.ts (+ test)        # where a renewal stands, groups, snooze times
│   ├── commands/*.ts                          # create, update, delete, files, renewals, snooze, job, erase
│   └── queries/*.ts                           # list, get, deleted, cars, upcoming, for bill, for task
├── modules/tasks/
│   ├── commands/renewals.ts                   # createRenewalTask, syncRenewalTask, finish, cancel
│   ├── queries/renewals.ts                    # getRenewalTasks, listRenewalHistory
│   ├── queries/task-rows.ts                   # renewal kind on every summary
│   └── notify.ts                              # renewal_coming_up in the withdraw lists
├── modules/finance/queries/getBillLinks.ts
├── modules/notifications/rules/catalog.ts, messages.ts  # the type, its buttons, its texts
├── app/(app)/(shell)/
│   ├── documents/                             # list, [id], new, [id]/edit, deleted, actions.ts
│   ├── navigation.ts                          # Documents after Events
│   ├── tasks/[id]/                            # "Renewed until?" before CostDialog; the kind's words
│   ├── page.tsx, TodayRenewals.tsx            # Today's section
│   ├── money/bills/[id]/page.tsx              # the bill's documents
│   └── notifications/act-core.ts              # snooze_day, snooze_week
├── app/document-files/[...path]/route.ts      # serving files
├── ui/components/DocumentRow.tsx, FileRow.tsx # new, with tests
└── app/dev/ui/page.tsx                        # the gallery: the two new components

messages/he.json, en.json                      # documents.*, notifications.renewal_coming_up, tasks.renewal.*

tests/
├── integration/documents*.test.ts, renewals.test.ts, snoozes.test.ts, isolation.test.ts (+ documents)
└── e2e/documents.spec.ts, renewals.spec.ts, today.spec.ts, release-gate

docs/
├── product/documents.md, notifications.md, ui-ux.md, privacy.md, tasks.md  # this PR
├── architecture/architecture.md, data-model.md, decisions.md (#93–#96)    # this PR
├── runbooks/account-erasure.md                # with the erasure task
└── pre-production-checks.md                   # with the form's task (camera roll, PDF on a phone)
```

**Structure Decision**: unchanged from spec 001. This spec adds the `documents` module (named in the constitution since spec 001), a few public functions in `tasks` and `finance`, one notification type, and one bucket.

## Build order (input for `/speckit-tasks`)

Each step is one or more task pull requests into `main` (or a batch, when you call `/batch-tasks`). Screens start at step 3, behind `documents`.

1. **Database and rules** (data-model.md, R1, R2): migrations 0035 and 0036, pgTAP, regenerated types, `documents` in `FEATURES`; the module's skeleton (schemas, errors, `current.ts`); `rules/renewal-state.ts` with unit tests on every state and boundary; isolation tests for both tables.
2. **Renewal tasks in tasks** (R3): `createRenewalTask`, `syncRenewalTask`, `finishRenewalTask`, `cancelRenewalTask`, `getRenewalTasks`, `listRenewalHistory`; the kind's words wherever a task title shows (lists, Today, calendar, task page), in he and en.
3. **Documents, US1–US3 without files:** `DocumentRow` in `@/ui`; create, update, delete, restore, the list with groups and filters, a document's page, deleted documents; navigation; `ensureRenewal` when saving inside the window; `getBillLinks` and the bill link both ways.
4. **Files, US1–US2:** `FileRow` in `@/ui`; the bucket's rules (already in 0035, tested here), `/document-files`, upload with photo resizing, replace and remove, ID documents refused everywhere, the type-change warning. Adds the phone checks to `docs/pre-production-checks.md`.
5. **The job and "Renewal coming up", US4, US9 first half:** migration 0037–0038, the type and texts, `createDueRenewals`, the job and its registry entry, "Renewals" in personal settings, the withdraw lists.
6. **Snoozes, US9:** `snoozeRenewal`, the two buttons in `act-core.ts` and the list, `sendDueSnoozes`, the 7-day and 1-day limits.
7. **Renewed, US5:** "Renewed until?" in the task page, skipping "Did this cost anything?" for linked bills, "Waiting for a new date", direct date changes, "Create the renewal task again".
8. **Today, US7.**
9. **Erasure, seed, isolation and the switch, US8:** `eraseMember` and the runbook step, `seed-documents.ts`, the speed script, the full role and isolation sweep, the production-mode release gate, privacy page text.
10. **Release:** you run the quickstart and turn on `documents` in production (with `tasks` and `notifications`).

Steps 3 and 4 need steps 1–2. Steps 5–6 and step 7 don't depend on each other once step 3 is in; either can go first. Step 8 needs step 3.

## Owner actions (things only you can do)

| When | What | Guide |
| --- | --- | --- |
| This PR | Approve the plan, including flagged points 1–9, and the product-doc changes. | This PR |
| Each task or batch | Run its "How to test" on the preview, then merge. | The pull request |
| Step 10 | Run the quickstart on a preview, then turn on `documents` in production. `tasks` and `notifications` must be on too. Then do the new phone checks in your next pre-production round. | quickstart.md, release-switches runbook, pre-production-checks.md |

Nothing needs keys, accounts or settings in Vercel or Supabase. The bucket is created by migration 0035.

## Risks

| Risk | Mitigation |
| --- | --- |
| A renewal task is created twice, or never | `renewal_for` is set in the same transaction as the task, with the document row locked (R2); the job catches up every hour; tests run the job twice, two saves at once, and a missed day (SC-001). |
| A document and its task disagree | The document never stores the task's status; it reads it (R2). Tests drive the task through every path (app, notification, member removal, delete) and check the document. |
| Someone opens a file they shouldn't | Its own private bucket; the read rule checks the house and that it's a live document's current file; served only through Homi with the person's session; pgTAP and integration tests from another house, a deleted document and a replaced file. |
| A file is stored for an ID document | A table check, the upload rule and the module all refuse it; pgTAP proves each. |
| A PDF runs script in Homi's name | Served with `Content-Security-Policy: sandbox` and `nosniff`; checked by its first bytes and by the bucket's types. |
| Storage fills | 3 MB per document, one per document, photos made smaller; usage is noted in the release notes. |
| Snoozes come back to the wrong person, or after the task was taken | Own-member policy; the job checks the task's state before sending; tests with two adults and a taken task (SC-008). |
| Production changes before you approve | The `documents` switch hides everything and stops the job; the release-gate test runs in production mode. |

## Complexity Tracking

No constitution violations. Nothing to justify.
