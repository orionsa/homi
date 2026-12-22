---
description: "Tasks for spec 010 — Documents and renewals"
---

# Tasks: Documents and renewals

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/routes.md](contracts/routes.md), [contracts/documents-module.md](contracts/documents-module.md), [quickstart.md](quickstart.md)

**Tests**: REQUIRED (constitution IV).
- Every acceptance criterion of this spec appears in the name of at least one automated test, with the spec number first: `"010 AC-4.3 running the renewals check twice creates one task"` (decision #54).
- `npm run check:ac` requires a criterion's test once a ticked task lists it under **Covers**, and every criterion once all tasks are ticked.
- No manual-only exceptions. Two checks need a real phone (choosing a photo from the camera roll, opening a PDF in the installed app); T014 adds them to [docs/pre-production-checks.md](../../docs/pre-production-checks.md) and tests the same thing on a laptop by choosing a file (plan, constitution check IV).
- Integration tests never call Apple or Google: spec 008's fake push service records what would have been sent. The job and snoozes are tested with a fixed clock.

**Organization**: one task = one pull request on branch `010-documents-renewals/<task-id>` into `main`, or a batch of consecutive tasks when the product owner calls `/batch-tasks` (constitution 3.0.0).
- **Order:** the plan's build order. First the tables, the renewal rules and the task functions, with no screens. Then documents without files, then files, then the job and "Renewal coming up", snoozes, "Renewed until?", Today, and the sweep.
- **Most stories** are split into a module task (functions and integration tests) and a screens task.
- **User Story 8** (only the house's adults, and the switch) is built into every task and checked across everything in T023.

**Story order**: by the plan, not strictly by priority. US3's list comes with US1, because a document you add has to show somewhere. US2 comes with files (T012–T014), since an ID document is defined by having none. US6 (P2) comes before files because the edit form is where a type change drops a file.

**"(… part)" in Covers**: the task builds and tests that part of the criterion; a later task finishes it. The test it adds already carries the criterion's id.

**Release switch** (`documents`, research R11):
- **Every new page** (`/documents`, `/documents/new`, `/documents/[id]`, `/documents/[id]/edit`, `/documents/deleted`) and `/document-files/[...path]` call `requireReleased("documents")` and `requireReleased("tasks")`; every new action checks both.
- **Every new part of an existing page** (Documents in navigation, a renewal's "Document" link on the task page, "Renewed until?", the bill's documents, Today's Renewals) shows only when both are released (and `finance` for the bill parts); otherwise the page is exactly as before.
- **The `documents-renewals` job** does nothing in production while `documents`, `tasks` or `notifications` is off (T016).
- **"Renewals"** in personal settings follows the catalog's feature (`documents`), through spec 008's existing filter (T015).
- Locally and on previews every switch is on.

**Before T016 merges**, a document saved inside its window gets its renewal task at once (T005) but nobody is told and nothing creates tasks on later days. That's fine: it's all behind the switch.

**Owner first**: nothing. No keys, accounts or provider settings are needed; the bucket is created by migration 0035 (plan, "Owner actions"). T024 waits for the owner to run the quickstart and turn `documents` on in production.

**How to read a task**: the checklist line says what and where. The indented block says what must be merged first (**Blocked by**), which acceptance criteria it covers, the files, its own acceptance criteria, its tests, and the steps you run before ticking the pull request's checklist.

---

## Phase 1: Setup

No setup task. The plan (PR #146) and this list are the setup. No new package (plan, Technical Context).

---

## Phase 2: Foundational (tables, renewal rules, renewal tasks)

**Purpose**: the `documents` schema and the switch, the two task columns and the task functions documents call, the words before a renewal's title, and the pure renewal rules. No documents screens; nothing visible in production.

**Independent test**: `npm run test:db && npm run test:integration && npm run test:unit` pass, including the new `010 AC-…` tests, and spec 007's task tests pass unchanged.

- [x] T001 Add the `documents` schema, both tables, their checks and policies, the bucket and the `documents` switch in supabase/migrations/0035_documents.sql
  - **Blocked by**: none (the plan, PR #146, is merged)
  - **Covers**: AC-1.3 (database part), AC-2.2 (table part), AC-6.1 (database part), AC-8.1 (table part)
  - **Files**:
    - supabase/migrations/0035_documents.sql, supabase/tests/documents.test.sql (new);
    - src/lib/db/types.ts (regenerated with `npm run db:types`);
    - src/lib/release-switches.ts (`FEATURES` gains `"documents"`) and tests/integration/release.test.ts (the switch row, off);
    - tests/integration/isolation.test.ts (both new tables), tests/integration/fixtures.ts and tests/e2e/fixtures.ts (clean-up of both tables; one row in each for isolation);
    - docs/architecture/data-model.md only if the built tables differ from it (it was updated with the plan).
  - **Acceptance criteria**:
    - `documents.documents` and `documents.renewal_snoozes`, each through `platform.enable_household_table`, with `unique (house_id, id)` and the same grants and REST exclusion as other modules' tables.
    - Field rules exactly as in [data-model.md](data-model.md):
      - `documents.name`, `documents.type`, `documents.member_id` (composite key to `identity.members`, decision #61), `documents.car_label`, `documents.expires_on`, `documents.lead_days`, `documents.notes`, `documents.file_path`, `documents.file_name`, `documents.file_size`, `documents.recurring_expense_id`, `documents.renewal_task_id`, `documents.renewal_for`;
      - its four checks (one owner at most; no file on ID documents; the file's three columns together; the file under this house and document) and three indexes;
      - `renewal_snoozes.member_id`, `renewal_snoozes.document_id` (composite key), `renewal_snoozes.task_id`, `renewal_snoozes.remind_at`, `renewal_snoozes.sent_at`; its index and the unique "one waiting snooze per person and task"; its restrictive own-member policy.
    - The private `documents` bucket (3 MB, PDF, WebP, JPEG) with `documents.may_upload_file(name)` and `documents.may_read_file(name)` as its insert and select rules, and no update or delete rule ([data-model.md](data-model.md), Storage). Their tests come with T013.
    - `platform.release_switches` row `documents`, off.
  - **Tests**:
    - pgTAP (supabase/tests/documents.test.sql): each check (a document with both a member and a car, a passport with a file path, a file path without a name, a path under another document, a lead time of 0 or 181, an empty name are refused), the snooze unique index (a soft-deleted or sent snooze frees it), each composite key refusing a member or document of the other house.
    - pgTAP "010 AC-1.3 a document can't have both a member and a car".
    - pgTAP "010 AC-2.2 the table refuses a file on a passport, an ID card or a driving licence".
    - pgTAP "010 AC-6.1 a document change is in the house's audit log with who made it, and a document can't be hard-deleted".
    - pgTAP: a member can't read another member's snoozes (own-member policy).
    - Integration "010 AC-8.1 a member of House A can't read or change House B's documents or snoozes" (read, insert, update, soft delete, over both tables).
    - The convention test passes for both tables; release.test.ts finds the `documents` row.
  - **How to test manually**: `npm run db:reset && npm run test:db`: passes. In local Supabase Studio, `documents` has `documents` and `renewal_snoozes`, Storage has a private `documents` bucket, and the switch `documents` is off.

- [x] T002 [P] Add the renewal columns to tasks and the renewal functions documents call, in src/modules/tasks/commands/renewals.ts and src/modules/tasks/queries/renewals.ts
  - **Blocked by**: none
  - **Covers**: AC-4.4 (task part), AC-4.5 (for-whom part), AC-4.6 (task part)
  - **Files**:
    - supabase/migrations/0036_tasks_renewals.sql, supabase/tests/tasks-renewals.test.sql (new);
    - src/lib/db/types.ts (regenerated);
    - src/modules/tasks/commands/renewals.ts, src/modules/tasks/queries/renewals.ts (new), src/modules/tasks/index.ts (exports);
    - tests/integration/renewals.test.ts (new).
  - **Acceptance criteria**:
    - `tasks.renewal_document_id` and `tasks.renewal_kind` as in [data-model.md](data-model.md) (tasks.tasks, two new columns), with the check that they're set together and the index.
    - The six functions of [contracts/documents-module.md](contracts/documents-module.md#what-documents-call-in-tasks), each taking the caller's transaction and an explicit house id (and the house's time zone for the two that write a due date, as built):
      - `createRenewalTask`: an Open to-do with no assignee, due `dueOn`, titled `name`, with both columns, for-whom, and the house's default reminder (`refreshTaskReminders`); `created_by` is the actor, or null from the job (shown as "Homi"). Answers its id.
      - `syncRenewalTask`: kind, title, due date (moving its reminder) and for-whom of an Open, Waiting or Accepted renewal task, with the task locked, answering whether it did; nothing for a done or cancelled one.
      - `finishRenewalTask`: Done by the signed-in adult, as `markDone`, withdrawing its notifications.
      - `cancelRenewalTask`: as `cancelTask`, by the signed-in adult.
      - `getRenewalTasks`, `listRenewalHistory`.
    - Nothing else in tasks changes: every existing list, filter and notification treats a renewal task as an ordinary to-do (research R3).
  - **Tests**:
    - pgTAP: a task with `renewal_kind` but no `renewal_document_id` is refused, and the other way round.
    - Integration "010 AC-4.4 a renewal task is an open-pool to-do with the house's default reminder, and can be taken, assigned, declined and cancelled like any task".
    - "010 AC-4.5 a renewal task's for-whom is the member passed in, or none".
    - "010 AC-4.6 syncRenewalTask moves the due date and the reminder of an open renewal task, and leaves a done one alone".
    - `getRenewalTasks` answers status, assignee, done by and at, and deleted; `listRenewalHistory` answers only done renewal tasks of that document, newest first.
    - Spec 007's task tests pass unchanged.
  - **How to test manually**: `npm run db:reset && npm run test:integration -- renewals`: passes. `npm run dev`: Tasks looks and works as before.

- [x] T003 Show the words before a renewal's title wherever a task title shows, in each person's language
  - **Blocked by**: T002
  - **Covers**: AC-4.5 (title part)
  - **Files**:
    - src/modules/tasks/queries/task-rows.ts (`renewalKind` on every task summary), src/modules/tasks/index.ts (types);
    - a small helper for the title with its words, used by the task list, Today's task sections, the calendar and the task page (for example src/app/(app)/(shell)/tasks/renewal-title.ts, + test);
    - src/app/(app)/(shell)/tasks/[id]/page.tsx (the words and a "Document" link to `/documents/<id>`, shown only while `documents` and `tasks` are released);
    - messages/he.json, messages/en.json (`tasks.renewal.renew`, `.car_test`, `.warranty`, `tasks.renewal.document`);
    - tests/e2e/renewals.spec.ts (new).
  - **Acceptance criteria**:
    - A renewal task's title shows as "Renew: <name>", "Car test: <name>" or "Warranty ends: <name>" by `renewal_kind`, in the viewer's language, in the task list, Today's task sections, the calendar and the task page (research R3). An ordinary task shows exactly as before.
    - The task page of a renewal task links to its document while documents are released; with `documents` off there's no link and the words still show.
  - **Tests**:
    - Unit: the helper gives each kind's words in he and en, and the plain title for a task without a kind.
    - E2E "010 AC-4.5 a renewal task shows its kind's words in the list, on Today and in the calendar, in each person's language, and links to its document" (a renewal task inserted by the test's fixture).
  - **How to test manually** (preview link, House A; there's no seeded renewal yet, so use the one the test fixture adds, or `npm run test:e2e -- renewals` locally):
    1. `npm run test:e2e -- renewals`: passes.
    2. Open Tasks: every ordinary task looks as before.

- [x] T004 [P] Add the documents module's skeleton and the renewal rules, in src/modules/documents/ and src/modules/documents/rules/renewal-state.ts
  - **Blocked by**: T001
  - **Covers**: AC-1.2 (schema part), AC-1.8 (schema part), AC-3.1 (rule part), AC-3.2 (rule part), AC-4.1 (rule part), AC-9.5 (rule part)
  - **Files**:
    - src/modules/documents/index.ts, schemas.ts (+ schemas.test.ts), errors.ts (+ errors.test.ts), current.ts (new);
    - src/modules/documents/rules/renewal-state.ts and renewal-state.test.ts (new);
    - the boundaries lint config, if it lists modules by name (it should already name `documents`, constitution II).
  - **Acceptance criteria**:
    - `documentInputSchema` per [data-model.md](data-model.md): `documents.name`, `documents.type`, `documents.expires_on`, `documents.member_id` or `documents.car_label` (not both), `documents.notes`, `documents.lead_days` (default 30), `documents.recurring_expense_id`. `documentFileSchema` per `documents.file_name` and `documents.file_size`, narrowed to a PDF starting with `%PDF-`, or WebP or JPEG (research R7).
    - `DocumentError` with the codes of [contracts/documents-module.md](contracts/documents-module.md) (`DOCUMENT_ERROR_CODES`, with `not-allowed` as every module has), each with its message in `documents.errors.*` in he and en (as built).
    - `ID_DOCUMENT_TYPES` = passport, ID card, driving licence; `renewalKindFor(type)` as in data-model.md.
    - `renewal-state.ts`, pure, with "today" passed in (research R2, R12):
      - `windowStart(expiresOn, leadDays)`, `isInsideWindow(today, …)`;
      - `groupOf(today, doc)`: `renew_soon` / `later` / `expired` (AC-3.1);
      - `renewalState(doc, task)`: later, open, waiting for a new date, cancelled, due with no task yet (research R2's table);
      - `daysToExpiry` for "in 12 days" / "expired 3 days ago";
      - `snoozeTime(now, houseZone, days)` at 09:00 house time, and `snoozesThatFit(now, expiresOn, zone)`: a button is left out when its time is on or after the expiry date (AC-9.5).
  - **Tests**:
    - Unit "010 AC-1.2 the type list is insurance, warranty, car test, driving licence, passport, ID card, other".
    - "010 AC-1.8 the lead time defaults to 30 and accepts 1 to 180".
    - "010 AC-3.1 a document is renew soon from the window's first day, expired from the day after its expiry date, later before its window", with the boundaries: the day before the window, its first day, the expiry day, the day after.
    - "010 AC-3.2 each renewal state is worked out from the document and its task" (every row of research R2's table, a deleted task counted as cancelled).
    - "010 AC-4.1 the window starts at expiry minus lead days in the house's calendar", across the spring and autumn clock changes.
    - "010 AC-9.5 in a week isn't offered in the last 7 days, tomorrow not on the last day".
    - Schema tests: both owners refused; an over-long name, car or note refused; a `.docx` and a 3 MB + 1 byte PDF refused by `documentFileSchema`.
  - **How to test manually**: `npm run test:unit -- documents`: passes.

**Checkpoint**: the tables, the task functions and the rules exist and are tested; nothing is visible yet.

---

## Phase 3: User Story 1 — Adding a document (P1) 🎯 MVP, with the list (US3)

**Goal**: adults add documents and see them in Documents, grouped; a document saved inside its window gets its renewal task at once.

**Independent test**: on a preview link, add one document of each type, with and without a member, a car, notes and a linked bill, and see each in the list with its details; add one expiring in 10 days and see its renewal task in Tasks.

- [x] T005 [US1] Add `createDocument`, `updateDocument`, `deleteDocument`, `restoreDocument`, `ensureRenewal` and finance's `getBillLinks`
  - **Blocked by**: T002, T004
  - **Covers**: AC-1.1 (module part), AC-1.3 (module part), AC-1.7 (module part), AC-1.8 (module part), AC-1.9 (module part), AC-4.2, AC-4.3 (module part), AC-4.6 (module part), AC-6.1 (module part), AC-6.2 (module part), AC-6.3 (module part)
  - **Files**:
    - src/modules/documents/commands/{create,update,delete,renewals}.ts (new; `ensureRenewal` in renewals.ts, not exported), src/modules/documents/commands/document-store.ts (new: the row lock and the member and bill checks they share), src/modules/documents/index.ts;
    - src/modules/finance/queries/getBillLinks.ts (new), src/modules/finance/queries/loadBills.ts (a `billIds` option) and src/modules/finance/index.ts;
    - tests/integration/documents.test.ts (new; also tests `getBillLinks`, and `ensureRenewal` directly for two runs at once).
  - **Acceptance criteria**:
    - As in [contracts/documents-module.md](contracts/documents-module.md) for these commands, except the file (T013), the direct date change that finishes a task (T019) and the notification (T016):
      - `createDocument` checks the member is a member of the house (kids included) and the bill is live through `finance.getBillLinks`, refusing `not-found` and `bill-not-found`.
      - `updateDocument` refuses `changed` when `seenUpdatedAt` is stale; when the name, type, expiry date or member changed it calls `tasks.syncRenewalTask` with the new kind, name, due date and for-whom (AC-4.6), and only if that task was still open sets `documents.renewal_for` to the new expiry date, so no second task is made for it; a change to an ID type clears the file; then `ensureRenewal`.
      - `deleteDocument` soft-deletes and calls `tasks.cancelRenewalTask` for an open renewal task, in the same transaction. `restoreDocument` clears `deleted_at` and `documents.renewal_for`, then `ensureRenewal`.
    - `ensureRenewal` locks the row (`for update`); if the document is live, inside its window or expired, and `documents.renewal_for` isn't its `documents.expires_on`, it calls `tasks.createRenewalTask` (kind from the type, title the name, for-whom the member) and sets `documents.renewal_task_id` and `documents.renewal_for` (research R2).
    - `finance.getBillLinks(tx, ids)`: for each id of the caller's house, name, amount per payment ("about" for a variable bill), and whether it's live (not deleted, not ended). Read only.
  - **Tests**:
    - Integration "010 AC-1.1 a document with a name, type and expiry date is saved for the caller's house".
    - "010 AC-1.3 a kid can own a document, and a member of another house can't".
    - "010 AC-1.7 a document can be linked to a live bill and not to an ended or deleted one".
    - "010 AC-1.8 a document's lead time is saved, 30 when not given".
    - "010 AC-1.9 a document expiring yesterday is saved and gets its renewal task at once".
    - "010 AC-4.2 a document saved inside its window gets one renewal task due on its expiry date; one saved before it gets none"; also an expiry date moved earlier into the window, and a longer lead time, create the task at once; a shorter one leaves an open task alone (edge cases).
    - "010 AC-4.3 two saves at once create one renewal task" (two transactions in parallel).
    - "010 AC-4.6 changing the expiry date inside the window moves the open task's due date"; renaming the document renames its open task.
    - "010 AC-6.1 a change is saved and refused as changed when someone saved in between".
    - "010 AC-6.2 deleting a document cancels its open renewal task in the same change".
    - "010 AC-6.3 restoring a document inside its window creates a new renewal task".
  - **How to test manually**: `npm run test:integration -- documents`: passes. (Screens come with T008.)

- [x] T006 [US3] Add `listDocuments`, `getDocument`, `listDeletedDocuments`, `listCarLabels` and `listForBill` in src/modules/documents/queries/
  - **Blocked by**: T005
  - **Covers**: AC-1.4 (module part), AC-3.1 (module part), AC-3.2 (module part), AC-3.3 (module part), AC-3.5 (module part), AC-6.5 (module part), AC-8.4 (documents part)
  - **Files**: src/modules/documents/queries/{list,get,deleted,cars,forBill}.ts (new; list.ts also holds the row reading and owners the others share), src/modules/documents/index.ts, tests/integration/documents-list.test.ts (new)
  - **Acceptance criteria**:
    - As in [contracts/documents-module.md](contracts/documents-module.md), Queries, for these five, by research R12: one query for the documents (filters `memberId`, `carLabel`, `type` in SQL), one `tasks.getRenewalTasks` call, then `rules/renewal-state.ts`.
    - Each row: group, renewal state, owner (member's name and colour; "former member" for a removed member; or the car), days to expiry, the open task's assignee or none.
    - `getDocument` adds its bill through `finance.getBillLinks` (left out when not live, AC-6.5), its current task, and past renewals through `tasks.listRenewalHistory`. A deleted document or one of another house answers `not-found`.
    - `listCarLabels`: distinct car labels of the house's live documents, sorted.
  - **Tests**:
    - Integration "010 AC-3.1 documents come grouped renew soon, later and expired, soonest first, expired most recent first".
    - "010 AC-3.2 each row has its owner, days to expiry and who has its renewal".
    - "010 AC-3.3 filters by member, car and type combine".
    - "010 AC-3.5 a document answers its fields, bill, current task and past renewals".
    - "010 AC-1.4 car suggestions are the house's car labels, once each".
    - "010 AC-6.5 an ended or deleted bill isn't shown on its document, and is again when restored".
    - "010 AC-8.4 a removed member's document stays, as former member, and its open task follows spec 007's rules".
    - Every query reads only the caller's house.
  - **How to test manually**: `npm run test:integration -- documents-list`: passes.

- [x] T007 [P] [US3] Add `DocumentRow` to `@/ui` and the gallery, in src/ui/components/DocumentRow.tsx
  - **Blocked by**: none
  - **Covers**: AC-3.2 (component part)
  - **Files**: src/ui/components/DocumentRow.tsx and DocumentRow.test.tsx (new), src/ui/index.ts, src/app/dev/ui/page.tsx and src/app/dev/ui/sections/DocumentsSection.tsx (the gallery), tests/e2e/gallery.spec.ts, messages/{en,he}.json (`documents.types`, `documents.row`, the gallery's samples), docs/architecture/ui-components.md
  - **Acceptance criteria**:
    - A row with the document's name, its type, its owner (a member's `Avatar` and colour, or a car icon and label, or nothing), its expiry date and how far away, and a state line in words (for example "Dana has it", "Open pool", "Renewed? Enter the new expiry date"); the whole row is a link.
    - Texts are passed in (the component has no strings of its own); logical start/end layout; the state never shown by colour alone.
  - **Tests**: unit "010 AC-3.2 DocumentRow shows its name, type, owner, expiry and state in words", in rtl and ltr. The gallery shows it in each state.
  - **How to test manually**: `npm run dev`, open `/dev/ui`: `DocumentRow` in each state, in Hebrew and English, at phone size.

- [x] T008 [US1] Add Documents: navigation, the list, the form for a new document and a document's page, behind `documents`
  - **Blocked by**: T003, T006, T007
  - **Covers**: AC-1.1, AC-1.2, AC-1.3, AC-1.4, AC-1.6, AC-1.8, AC-1.9, AC-3.1, AC-3.2, AC-3.4, AC-3.5 (without the file and the renewal buttons), AC-8.6 (pages part)
  - **Files**:
    - src/app/(app)/(shell)/navigation.ts and navigation.test.ts (Documents after Events, while released);
    - src/app/(app)/(shell)/documents/{page,DocumentsList,DocumentsScreen}.tsx, documents/new/page.tsx, documents/DocumentForm.tsx, documents/[id]/page.tsx, documents/actions.ts (create), documents/{documents-server,document-shown,form-data}.ts and documents/release-gate.test.ts (new); src/ui/icons.tsx (the Documents icon);
    - messages/he.json, messages/en.json (`documents.*`);
    - tests/e2e/documents.spec.ts (new), tests/e2e/production/documents.spec.ts (new), tests/e2e/fixtures.ts (`addDocumentTo`, `linkRenewalTask`, `renewalTasksOf`, `removeDocument`).
  - **Acceptance criteria**:
    - The pages of [contracts/routes.md](contracts/routes.md) for `/documents`, `/documents/new` and `/documents/[id]`, without the file (T014), the bill (T009) and the renewal buttons (T020). Filters and the side-by-side layout come with T010.
    - The form: type (a `Select`, in the member's language), name, whose (a `SegmentedControl`: a member, chosen with a `Select` that includes kids; "a car" with a `Combobox` of `listCarLabels`; or the house), expiry date, "Start the renewal this many days before" (1–180, 30 to start), notes. Errors keep what was typed (`sendKeepingValues`). Save goes to the document. *(As built: `Select`s rather than chips, as tasks' and money's forms choose from seven or more options; the owner kinds are a `SegmentedControl` so only one can be chosen, AC-1.3.)*
    - The list: the three groups with `DocumentRow`; empty: one line on what Documents is for, and "Add".
    - A document's page: every field, its renewal state and current task (assignee or "open pool", opening `/tasks/<id>`), past renewals.
    - Both pages and the action check `documents` and `tasks`; with either off, "page not found" and no Documents in navigation.
  - **Tests**:
    - E2E (phone, he and en) "010 AC-1.1 an adult adds a document and sees it in the list", "010 AC-1.2 the type choices are in the member's language", "010 AC-1.3 a document can be a member's, a car's or the house's, not two", "010 AC-1.4 a car name already used is suggested", "010 AC-1.6 notes are saved and shown", "010 AC-1.8 the lead time can be changed from 30", "010 AC-1.9 a past expiry date is saved as expired with its renewal task".
    - "010 AC-3.1 the list shows renew soon, later and expired", "010 AC-3.2 a row's state is in words", "010 AC-3.4 with no documents, one line and Add", "010 AC-3.5 a document's page shows its fields, its renewal task and past renewals".
    - Production e2e "010 AC-8.6 with documents off there's no Documents in navigation and /documents is page not found".
    - navigation.test.ts: Documents after Events, only while both switches are on.
  - **How to test manually** (preview link, House A):
    1. The menu has Documents after Events. With no documents: one line on what it's for, and "Add".
    2. Add "Car insurance": Insurance, a car "Mazda 3", expiring in about 5 months. It's under "Later", with the car and "in 5 months".
    3. Add another document for a car: "Mazda 3" is suggested.
    4. Add Noam's passport (a kid), expiring in 10 days, with notes: it's under "Renew soon", with Noam's name and colour, and "Open pool"; open it: the notes, and the renewal task "Renew: Passport" linking to the task.
    5. Add a warranty that expired yesterday: under "Expired", "expired 1 day ago", with its task "Warranty ends: …".
    6. Try to save without a name: refused, what you typed stays.
    7. Do steps 2 and 5 once in English.

- [x] T009 [US1] Link a document to a recurring bill, shown both ways
  - **Blocked by**: T008
  - **Covers**: AC-1.7, AC-6.5, AC-8.6 (bill part)
  - **Files**: src/app/(app)/(shell)/documents/DocumentForm.tsx and form-data.ts (the bill picker, from `finance.listBills`, only while `finance` is released), documents/actions.ts, documents/[id]/page.tsx (the bill's name and amount, opening `/money/bills/<id>`), src/app/(app)/(shell)/money/bills/[id]/page.tsx (its documents through `documents.listForBill`, only while `documents` and `tasks` are released), messages/he.json, messages/en.json, tests/e2e/documents.spec.ts, tests/e2e/fixtures.ts (`setBillEnd`), documents/release-gate.test.ts
  - **Acceptance criteria**:
    - The form offers live bills only; the document shows its bill and opens it; the bill shows its documents and opens each (research R8).
    - An ended or deleted bill isn't shown on the document; restored, it is again.
    - With `finance` off there's no bill picker or bill on the document; with `documents` off the bill page is exactly spec 003's.
  - **Tests**:
    - E2E "010 AC-1.7 a document linked to a bill shows it, and the bill shows the document", "010 AC-6.5 ending the bill hides the link, restoring it brings it back".
    - Release gate (unit, src/app/(app)/(shell)/documents/release-gate.test.ts) "010 AC-8.6 with documents off a bill shows no documents" and "… with finance off a document has no bill picker and shows no bill". *(As built: a production-mode browser test can't open a bill there while `finance` is off, so the page's gate is checked in its source, as spec 007's task page is.)*
  - **How to test manually** (preview link, House A):
    1. Edit "Car insurance" from T008 (or add a document) and link the yearly car insurance bill: the document shows the bill's name and amount; tap it: the bill's page lists the document; tap that: back on the document.
    2. End the bill (spec 003): the document no longer shows it. Undo the end: it's back.

---

## Phase 4: User Story 3 — The documents list: filters and the wide screen (P1)

**Goal**: filter the list, and use a laptop's width.

**Independent test**: on a preview link, filter by member, car and type, combine and clear; on a laptop window, the list and the open document side by side.

- [x] T010 [US3] Add the list's filters and the side-by-side layout from 1024 px
  - **Blocked by**: T008
  - **Covers**: AC-3.3, AC-3.6
  - **Files**: src/app/(app)/(shell)/documents/{page,DocumentsList,DocumentFilters}.tsx, documents/[id]/page.tsx (inside `Columns` beside the list from 1024 px; on phones the list isn't shown there), messages/he.json, messages/en.json, tests/e2e/documents.spec.ts, tests/e2e/shell/documents.spec.ts
  - **Acceptance criteria**:
    - Filters for member, car and type in the address (`?member=&car=&type=`), combining and clearable; only filters that have values are offered. *(As built: `Select`s that act at once, like Tasks' filters (spec 007), rather than chips.)*
    - One column on phones; from 1024 px the list and the open document sit side by side (`Columns`, as money's screens, spec 006).
  - **Tests**:
    - E2E "010 AC-3.3 filters by member, car and type combine and clear".
    - E2E (desktop and phones, tests/e2e/shell/documents.spec.ts, since only shell tests run on the desktop profiles) "010 AC-3.6 on a computer the list and the open document sit side by side; on a phone one column".
  - **How to test manually** (preview link, House A, with the documents from T008):
    1. Filter by Noam: only his. Add the type Passport: still his passport. Clear: everything.
    2. Filter by the car "Mazda 3": only its documents.
    3. On a full laptop window, open a document: the list stays beside it. At phone size (dev tools, 390 px): one column.

---

## Phase 5: User Story 6 — Changing and deleting documents (P2)

**Goal**: edit any field, delete with undo, restore from "Deleted documents".

**Independent test**: on a preview link, edit every field of a document, delete one with an open renewal task and see the task cancelled, restore it and see a new task.

- [x] T011 [US6] Add editing, deleting with undo, and "Deleted documents" with restore
  - **Blocked by**: T008
  - **Covers**: AC-4.6 (screen part), AC-6.1, AC-6.2, AC-6.3
  - **Files**: src/app/(app)/(shell)/documents/[id]/edit/page.tsx, documents/deleted/{page,RestoreDocumentButton}.tsx, documents/DocumentButtons.tsx (new), documents/[id]/page.tsx (Edit, Delete with the undo toast), documents/page.tsx ("Deleted documents"), tests/e2e/fixtures.ts (`auditOf`), documents/DocumentForm.tsx (filled, with `seenUpdatedAt`), documents/actions.ts (update, delete, restore), messages/he.json, messages/en.json, tests/e2e/documents.spec.ts
  - **Acceptance criteria**:
    - `/documents/[id]/edit` and `/documents/deleted` as in [contracts/routes.md](contracts/routes.md), except the type-change warning (T014).
    - Delete shows the usual undo toast; "Deleted documents" at the bottom of the list lists them with "Restore".
    - Actions revalidate `/documents`, the document, `/tasks` and `/`.
  - **Tests**:
    - E2E "010 AC-6.1 an adult changes every field and the change is in the house's history".
    - "010 AC-6.2 deleting a document removes it from the list and cancels its open task; undo brings it back".
    - "010 AC-6.3 restoring a document inside its window creates a new renewal task".
    - "010 AC-4.6 moving the expiry date by a few days moves the open task's due date".
  - **How to test manually** (preview link, House A):
    1. Edit Noam's passport: change its name, notes and lead time; save: the changes show. *(The house's history has no screen yet; the automated test checks the audit log has the change, by you.)*
    2. Move its expiry date 3 days later: its renewal task's due date moves too.
    3. Delete it: gone from the list, and its task is cancelled in Tasks. Tap Undo: it's back, with a new task in the open pool.
    4. Delete it again, wait for the toast to go, open "Deleted documents" and restore it: back in the list, with a renewal task.

---

## Phase 6: User Story 2 — ID documents keep only the expiry date, and files (P1)

**Goal**: one file per document (a PDF up to 3 MB, or a photo), private to the house; none ever for an ID document.

**Independent test**: on a preview link, attach a PDF and a photo and open them; a passport has no file field; House B can't open House A's file by its address; automated tests prove the database and the bucket refuse a file for an ID document.

- [x] T012 [P] [US1] Add `FileRow` to `@/ui` and the gallery, in src/ui/components/FileRow.tsx
  - **Blocked by**: none
  - **Covers**: AC-1.5 (component part), AC-6.4 (component part)
  - **Files**: src/ui/components/FileRow.tsx and FileRow.test.tsx (new), src/ui/index.ts, src/ui/icons.tsx (`ExternalLink`, `FileImage`, `RefreshCw`), src/app/dev/ui/page.tsx and sections/DocumentsSection.tsx, tests/e2e/gallery.spec.ts, messages (`documents.file`, the gallery's samples), docs/architecture/ui-components.md
  - **Acceptance criteria**: a file's icon (PDF or photo), its name and size, and "Open", "Replace", "Remove" buttons (each optional, texts passed in); "Open" opens its link in a new tab; logical start/end layout.
  - **Tests**: unit "010 AC-1.5 FileRow shows the file's name and size and opens it in a new tab", "010 AC-6.4 FileRow offers Replace and Remove", in rtl and ltr.
  - **How to test manually**: `npm run dev`, open `/dev/ui`: `FileRow` for a PDF and a photo, in Hebrew and English.

- [x] T013 [US2] Store, attach and serve document files, refusing them for ID documents everywhere
  - **Blocked by**: T005
  - **Covers**: AC-1.5 (server part), AC-2.2, AC-2.3 (server part), AC-6.4 (server part), AC-8.1 (file part), AC-8.2
  - **Files**:
    - src/lib/document-files/paths.ts and storage.ts (+ tests) (new): the path, the checks (`documentFileSchema`), upload with the person's session, read;
    - src/modules/documents/commands/files.ts (`attachFile`, `removeFile`) (new), commands/update.ts (a change to an ID type clears the file), src/modules/documents/index.ts;
    - src/modules/documents/queries/fileName.ts (`fileNameOf`, the current file's name for `Content-Disposition`, under the house rules) (new);
    - src/app/document-files/[...path]/route.ts (+ route.test.ts) (new), modelled on src/app/photos/[...path];
    - src/proxy.ts (+ test): leaves `/document-files/`'s `Cache-Control` and content security policy to the route (a PDF's address passes through the proxy, unlike photos', which skip it by extension);
    - supabase/tests/documents.test.sql (storage rules);
    - tests/integration/documents-files.test.ts (new), tests/e2e/headers.spec.ts (the file route's headers), tests/e2e/fixtures.ts (`addDocumentFile`; removing a test's stored document files).
    - As built, `updateDocument` already cleared the file on a change to an ID type (T005); T013 tests it.
  - **Acceptance criteria**:
    - Research R7: a new random path per upload under `<house>/documents/<document>/`; `attachFile` sets `documents.file_path`, `documents.file_name`, `documents.file_size`, refusing `id-document-file` and a path outside the document; `removeFile` clears them.
    - `updateDocument` to an ID type clears the three file columns in the same update (AC-2.3).
    - `may_upload_file` and `may_read_file` as in [data-model.md](data-model.md), Storage: a replaced, removed or dropped file, or the file of a deleted document, can't be read by anyone through the app.
    - `/document-files/[...path]` as in [contracts/routes.md](contracts/routes.md): the person's session, "not found" for anything else, the headers listed there (`nosniff`, `private` cache, and for a PDF `Content-Security-Policy: sandbox` and `Content-Disposition: inline` with the name). Gated by `documents` and `tasks`.
  - **Tests**:
    - pgTAP "010 AC-2.2 the bucket refuses an upload for a passport, an ID card or a driving licence", and refuses one for a deleted document or another house's.
    - pgTAP "010 AC-8.1 a member of another house can't read a document's file", and the replaced and deleted cases.
    - Integration "010 AC-1.5 a PDF up to 3 MB or a photo is attached and read back; a bigger PDF or another type is refused with what's allowed".
    - "010 AC-2.2 attachFile refuses a file for an ID document".
    - "010 AC-2.3 changing the type to an ID document drops the file, and its old address answers not found".
    - "010 AC-6.4 a replaced or removed file can't be read any more".
    - E2E headers "010 AC-8.2 a document file is served by Homi with a private cache, nosniff and, for a PDF, a sandbox".
  - **How to test manually**: `npm run test:db && npm run test:integration -- documents-files && npm run test:e2e -- headers`: pass. (The file field comes with T014.)

- [x] T014 [US2] Add the file to the form and the document's page, the ID-document line and notes hint, and the type-change warning
  - **Blocked by**: T011, T012, T013
  - **Covers**: AC-1.5, AC-2.1, AC-2.3, AC-2.4, AC-6.4
  - **Files**:
    - src/app/(app)/(shell)/documents/DocumentForm.tsx (the file field: PDF, or a photo made smaller by `resize.ts`; none for ID types, with the line why; the notes hint for ID types; asking "The file will be removed" before saving a type change to an ID type), documents/[id]/page.tsx (`FileRow` with Open, Replace, Remove), documents/actions.ts (upload then `attachFile`; remove);
    - messages/he.json, messages/en.json;
    - tests/e2e/documents.spec.ts (with small generated files, no personal data), tests/e2e/fixtures.ts if needed;
    - docs/pre-production-checks.md (choosing a photo from the camera roll for a document; opening a document's PDF from the installed app), with the spec, task, pull request and the `documents` switch.
    - As built: the file field is `FileField.tsx` (used by the form and, through `[id]/DocumentFile.tsx`, by the page), with `prepare-file.ts` (+ test) getting a chosen file ready on the phone; `document-shown.ts` gains `shownFile`; the edit page passes the saved file; the module gains `newFilePath` (a fresh path, refusing an ID document before anything is uploaded); `src/lib/document-files/paths.ts` gains the shared 3 MB limit and `formatFileSize`; next.config.ts raises server actions' body limit to 4 MB so a 3 MB PDF fits. If the file can't be stored after the document is saved, the form says so and opens the document's form again.
  - **Acceptance criteria**:
    - The form's file field and the page's file per [contracts/routes.md](contracts/routes.md) (`/documents/new`, `/documents/[id]`, `/documents/[id]/edit`) and research R7: photos made smaller on the device (1600 px, under 300 KB) as task photos are; a PDF sent as it is; what's refused is said in words.
    - ID types: no file field, and the line "For your safety, Homi keeps only the expiry date of ID documents, never a scan."; the notes show the hint not to write the document's number.
    - Changing the type of a document with a file to an ID type asks first; on saving, the file is gone from the document.
  - **Tests**:
    - E2E (phone and desktop, he and en) "010 AC-1.5 an adult attaches a PDF and a photo and opens them; a big PDF and a .docx are refused", "010 AC-2.1 an ID document has no file field and says why", "010 AC-2.3 changing to an ID type warns that the file will be removed and drops it", "010 AC-2.4 an ID document's notes hint not to write its number", "010 AC-6.4 replacing a file shows the new one, removing it shows none".
  - **How to test manually** (preview link, House A; a small PDF, a photo, a PDF over 3 MB and a `.docx` on your laptop):
    1. Open "Car insurance", Edit, attach the small PDF, save. On its page, "Open" shows the PDF in a new tab.
    2. Try the big PDF, then the `.docx`: each refused, saying what's allowed.
    3. Replace the PDF with the photo (choose the file): the photo opens; the old PDF's address (copied in step 1) now says "not found".
    4. Remove the file: the document shows none.
    5. Add a passport: no file field, the line says why, and the notes show the hint.
    6. Attach the PDF to "Car insurance" again, Edit, change its type to ID card: Homi says the file will be removed. Cancel. (Optionally save, and see the file gone.)
    7. Added to pre-production checks (no checkbox): a photo from the camera roll, and opening the PDF from the installed app.

---

## Phase 7: User Story 4 and User Story 9 (first half) — The renewals check and "Renewal coming up" (P1)

**Goal**: renewal tasks appear on the first day of their window without anyone saving, and every adult is told.

**Independent test**: on a preview link, add a document expiring in 31 days and run the job (or wait for it): no task; move the date to 30 days: a task, and the other adult gets "Renewal coming up"; run the job again: still one task.

- [x] T015 [US9] Add the `renewal_coming_up` notification type, its texts and buttons, and "Renewals" in personal settings
  - **Blocked by**: T002
  - **Covers**: AC-8.3, AC-9.4 (withdraw part), AC-9.6 (settings part), AC-8.6 (settings part)
  - **Files**:
    - supabase/migrations/0037_renewal_notification.sql, supabase/tests/notifications.test.sql;
    - src/lib/db/types.ts (regenerated);
    - src/modules/notifications/rules/catalog.ts and messages.ts (+ their tests), messages/he.json, messages/en.json (`notifications.renewal_coming_up`, the two snooze buttons, "Renewals");
    - src/modules/tasks/notify.ts (`renewal_coming_up` in `withdrawAsking` and `withdrawAll`) and its test;
    - tests/integration/renewal-notifications.test.ts (new), tests/e2e/notifications-settings.spec.ts, tests/e2e/production/documents.spec.ts (the production check sits with documents' other switch checks; with notifications also off there, it checks Profile and that a file address answers not found).
    - As built, also: profile/notifications/TypesForm.tsx and notifications/NotificationButtons.tsx know the new type and buttons (the buttons act with T018).
  - **Acceptance criteria**:
    - The catalog row of [data-model.md](data-model.md), Notifications: type, recipients, subject (`task`), params (`name`, `kind`, `expiresOn`, `owner`), buttons (`take`, `snooze_day`, `snooze_week`), feature `documents`.
    - The text "Renew: <name> (<owner>), expires <date>", "Car test: …", "Warranty ends: …" by kind, in the recipient's language; nothing from notes or the file.
    - Migration 0037: `notifications.is_type` gains the type; the queue's `actions` check gains `snooze_day` and `snooze_week`.
    - Taking, assigning, finishing, cancelling or deleting a renewal task withdraws its unsent `renewal_coming_up` (spec 008, R5).
    - "Renewals" in personal settings only while `documents` is released.
  - **Tests**:
    - Unit "010 AC-8.3 a renewal notification carries only the title with its words, the owner and the expiry date".
    - pgTAP: the type and both actions are accepted; an unknown action still refused.
    - Integration "010 AC-9.4 taking or cancelling a renewal task withdraws its unsent renewal notifications".
    - E2E "010 AC-9.6 Renewals is in personal settings and can be turned off"; production e2e "010 AC-8.6 with documents off Renewals isn't in personal settings".
  - **How to test manually** (preview link): Profile → Notifications lists "Renewals"; turn it off and on again. `npm run test:integration -- notifications`: passes.

- [x] T016 [US4] Add the hourly `documents-renewals` job, `createDueRenewals`, and send "Renewal coming up" when a renewal task is created
  - **Blocked by**: T005, T015
  - **Covers**: AC-4.1, AC-4.3, AC-4.4, AC-9.1, AC-9.8, AC-8.6 (job part)
  - **Files**:
    - supabase/migrations/0038_documents_renewals_job.sql (`cron.schedule`, hourly at minute 35);
    - src/modules/documents/commands/renewals.ts (`ensureRenewal` sends the notification; `createDueRenewals`), commands/job.ts, src/modules/documents/index.ts;
    - src/lib/jobs/documentsRenewals.ts (new) and registry.ts, scripts/run-job.ts (if it lists jobs) and their tests;
    - src/lib/privileged-key check list (the job uses the service role), docs/architecture/architecture.md (change-log line if anything differs);
    - tests/integration/renewals.test.ts, tests/e2e/renewals.spec.ts.
    - As built: the job's tests are in tests/integration/documents-renewals.test.ts (new; tests/integration/renewals.test.ts stays the tasks side) and jobs.test.ts (its schedule); the privileged-key list needed no change (jobs are already allowed); scripts/run-job.ts takes any registered name; the documents actions' `revalidateDocuments` became `afterDocumentsChange`, which also sends the house's due notifications right after the response. AC-9.8: `ensureRenewal` always makes an open-pool task, so the case is a task assigned right after it's made: that withdraws "Renewal coming up" and leaves only "asked".
  - **Acceptance criteria**:
    - Research R4: in each house where it's 09:00 or later, house time, `createDueRenewals` runs `ensureRenewal` (no actor) for every live document inside its window with no task for its expiry date; it catches up after missed runs and creates nothing on a second run.
    - Research R5: `ensureRenewal` enqueues `renewal_coming_up` to every adult (`identity.listAdults`) but the actor, with the snooze buttons that fit (T004), dedupe key `renewal:<task id>:coming-up`. A task created already assigned gets only spec 007's assignment notification.
    - `/api/jobs/documents-renewals` with the job secret; in production it does nothing while `documents`, `tasks` or `notifications` is off.
  - **Tests**:
    - Integration (fixed clock) "010 AC-4.1 on the window's first day, from 09:00 house time, the job creates one open-pool to-do due on the expiry date, titled by type, created by Homi"; at 08:59 it creates none.
    - "010 AC-4.3 running the job twice, or after missed days, gives each document one renewal task".
    - "010 AC-4.4 a renewal task gets the house's default reminder and the 2-day open-pool alert, and its first appearance notifies every adult".
    - "010 AC-9.1 every adult but the one who saved gets Renewal coming up with its three buttons; from the job, every adult".
    - "010 AC-9.8 a renewal task created already assigned sends only the assignment notification".
    - "010 AC-8.6 with documents off in production the job does nothing".
    - E2E "010 AC-9.1 the other adult sees Renewal coming up in their list, and tapping it opens the task".
  - **How to test manually** (locally, or a preview with a second adult signed in in another browser):
    1. As adult 1, add a document expiring in 31 days. Run `npm run job -- documents-renewals` (or wait for minute 35 on the preview): no task.
    2. Edit it to expire in 30 days: a task at once, in the open pool, due on the expiry date. Adult 2 gets "Renewal coming up" with "I'll take it", "Remind me tomorrow", "Remind me in a week"; adult 1 doesn't.
    3. Run the job again: still one task.
    4. As adult 2, tap the notification: the renewal task opens. Tap "I'll take it" on it: taken.

---

## Phase 8: User Story 9 (second half) — "Remind me later" (P1)

**Goal**: a snooze brings the notification back to that adult only, at 09:00, while nobody has taken the task.

**Independent test**: on a preview link, snooze "Renewal coming up" for tomorrow as one adult, run the job the next day (or move the clock locally): back for that adult only; take the task as the other, and see the snoozed one not come back.

- [x] T017 [US9] Add `snoozeRenewal` and send due snoozes from the `documents-renewals` job
  - **Blocked by**: T016
  - **Covers**: AC-9.3 (module part), AC-9.4, AC-9.5 (module part), AC-9.6, AC-9.7 (module part)
  - **Files**: src/modules/documents/commands/snooze.ts (new), commands/job.ts (`sendDueSnoozes` after `createDueRenewals`), src/modules/documents/index.ts, tests/integration/snoozes.test.ts (new)
    - As built: there is no commands/job.ts; `sendDueSnoozes` is in snooze.ts and the job (src/lib/jobs/documentsRenewals.ts) calls it after `createDueRenewals`. The notification is built once, `sendComingUp` in commands/renewals.ts, for the first one and each return.
  - **Acceptance criteria**:
    - `snoozeRenewal` and `sendDueSnoozes` as in [contracts/documents-module.md](contracts/documents-module.md) and research R6: `renewal_snoozes.remind_at` at 09:00 house time 1 or 7 days on; a new snooze replaces the person's waiting one; refused `changed` when the task was taken, done, cancelled or deleted, and `snooze-too-late` on or after the expiry date.
    - A due snooze that still applies is sent as a new `renewal_coming_up` to that person only (dedupe `renewal:<task id>:snooze:<snooze id>`, the buttons that still fit); every due snooze gets `renewal_snoozes.sent_at`, sent or not.
    - Quiet hours and "Renewals" turned off apply through `enqueue`.
  - **Tests** (fixed clock, two adults):
    - Integration "010 AC-9.3 a snooze for tomorrow comes back to that adult only at 09:00 house time; in a week, 7 days later; it can be snoozed again".
    - "010 AC-9.4 a snooze isn't sent once the task is taken, done, cancelled or its document deleted".
    - "010 AC-9.5 a snooze on or after the expiry date is refused".
    - "010 AC-9.6 a snooze that comes back in quiet hours waits for them to end; with Renewals off it's in the list but not on the phone; the 2-day alert still comes".
    - "010 AC-9.7 a snooze comes back as a new, unread notification".
    - A new snooze replaces the earlier one; both adults snoozing each get their own (edge cases); running the job twice sends each once.
  - **How to test manually**: `npm run test:integration -- snoozes`: passes. (The buttons come with T018.)

- [x] T018 [US9] Make "Remind me tomorrow" and "Remind me in a week" work from the phone and the notification list
  - **Blocked by**: T017
  - **Covers**: AC-9.2, AC-9.3, AC-9.5, AC-9.7
  - **Files**: src/app/(app)/(shell)/notifications/act-core.ts (`snooze_day`, `snooze_week` call `documents.snoozeRenewal`; `actionsThatApply` shows them while the task is Open and before the expiry), its test,
    - As built: act-core has no unit test file (it reads the database), so its tests are integration tests in tests/integration/snoozes.test.ts ("010 AC-9.5 …", "010 AC-9.2 …", "010 AC-9.3 …"); act.ts writes the answers; documents gains `snoozesOffered` for the list; the route and the service worker needed no change (they pass any button on). On a renewal, "someone already took it" names who ("Dana has it"); other tasks' answers are unchanged. src/app/api/notifications/[id]/action/route.ts (if it lists actions), the service worker's action list (if it lists them), messages/he.json, messages/en.json ("We'll remind you tomorrow", "… on <date>"), tests/e2e/notifications-actions.spec.ts
  - **Acceptance criteria**:
    - The buttons act from the phone and from the list like spec 008's "Paid" and "I'll take it": they answer when it'll come back, or what happened ("Dana has it").
    - "I'll take it" on a renewal notification takes the task as in the app; if someone else took it first, nothing changes and Homi says who has it.
    - A button left out by AC-9.5 isn't shown in the list either.
  - **Tests**:
    - Unit (act-core) "010 AC-9.5 the snooze buttons are offered only while the task is open and before their time reaches the expiry".
    - E2E "010 AC-9.2 I'll take it on a renewal notification takes the task, or says who has it", "010 AC-9.3 Remind me tomorrow from the list says when it will come back", "010 AC-9.7 a snoozed renewal comes back new and unread, with its buttons" (the job run by the test with a fixed clock).
  - **How to test manually** (locally, two browsers, two adults of House A; on a preview the job runs at minute 35 the next day instead):
    1. As adult 2, in the notification list, tap "Remind me tomorrow" on a "Renewal coming up": Homi says when.
    2. Locally, run the job with tomorrow's date after 09:00 (`npm run job -- documents-renewals` with the clock the README gives): adult 2 has it again, new and unread; adult 1 has nothing new.
    3. As adult 1, take the task. As adult 2, tap "Remind me in a week" on it: Homi says adult 1 has it, and nothing is saved.
    4. A renewal expiring in 5 days: its notification offers "Remind me tomorrow" but not "in a week".

---

## Phase 9: User Story 5 — Renewed: entering the new expiry date (P1)

**Goal**: finishing a renewal asks for the new date, so the next renewal comes on its own.

**Independent test**: on a preview link, mark a renewal task done and enter a new date; mark another done and skip, and see the document ask for it; change a document's date directly while its task is open and see the task done.

- [x] T019 [US5] Add `recordRenewal`, `recreateRenewal`, `getRenewalForTask`, and finish the open task on a direct date change
  - **Blocked by**: T006
  - **Covers**: AC-5.1 (module part), AC-5.3 (module part), AC-5.4, AC-5.5, AC-5.6 (module part), AC-5.7 (module part)
  - **Files**: src/modules/documents/commands/renewals.ts (`recordRenewal`, `recreateRenewal`), commands/update.ts (`tasks.finishRenewalTask` when the new date's window hasn't started), src/modules/documents/queries/forTask.ts (new), src/modules/documents/index.ts, tests/integration/renewals.test.ts
  - **Acceptance criteria**:
    - As in [contracts/documents-module.md](contracts/documents-module.md) and research R9: `recordRenewal` sets `documents.expires_on` to a later date, refusing `date-not-later`; the next task comes when the new window starts (or at once if the new date is already inside it). `recreateRenewal` clears `documents.renewal_for`, then `ensureRenewal`. `getRenewalForTask` answers the document id, its expiry date and `isLinkedToBill`, or null.
    - `updateDocument` with an open renewal task and a new date whose window hasn't started: the task is done by the caller (`finishRenewalTask`), no cost question.
  - **Tests**:
    - Integration "010 AC-5.1 a later date renews the document, and the next task comes on the new window's first day".
    - "010 AC-5.3 a renewal done without a date leaves the document waiting for one, with no new task for the old date"; a date on or before the old one is refused (edge case); a new date already inside its window creates the next task at once.
    - "010 AC-5.4 changing the date past the window on a document with an open task marks the task done by that adult".
    - "010 AC-5.5 Not done after all sends the task back and leaves the new expiry date".
    - "010 AC-5.6 a cancelled or deleted renewal task leaves the document cancelled, and Create again makes a new task".
    - "010 AC-5.7 Done from a reminder notification leaves the document waiting for a new date".
    - Two adults finishing at once: the second is refused, and isn't asked (edge case).
  - **How to test manually**: `npm run test:integration -- documents-renewed`: passes. (The dialogs come with T020.)
  - **As built**: the tests are in tests/integration/documents-renewed.test.ts (`npm run test:integration -- documents-renewed`), with "010 AC-5.2 …" for `isLinkedToBill` too. Besides the contract: `recordRenewal` also refuses `changed` while the renewal task is still on (open, asked or taken), since the date is then changed on the document (AC-5.4); `recreateRenewal` refuses `changed` unless the task was cancelled or deleted, so it can't make a second task. The concurrency edge case is two adults entering a new date at once: one is saved, the other refused `date-not-later` (the second `markDone` is already refused by spec 007's row lock).

- [x] T020 [US5] Ask "Renewed until?" on the task page, skip the cost question for linked bills, and show "Enter the new expiry date" and "Create the renewal task again"
  - **Blocked by**: T008, T009, T019
  - **Covers**: AC-5.1, AC-5.2, AC-5.3, AC-5.6, AC-5.7
  - **Files**: src/app/(app)/(shell)/tasks/[id]/RenewedDialog.tsx (new), tasks/[id]/page.tsx and CostDialog.tsx (the order, and skipping cost when `isLinkedToBill`), tasks' done action (or a documents action) calling `documents.recordRenewal`, src/app/(app)/(shell)/documents/[id]/page.tsx and DocumentsList.tsx ("Renewed? Enter the new expiry date" with a date field; "Renewal cancelled by <name>" with "Create the renewal task again"), documents/actions.ts, messages/he.json, messages/en.json, tests/e2e/renewals.spec.ts
  - **Acceptance criteria**:
    - Marking a renewal task done in the app asks "Renewed until?" (date, Save, Skip), then "Did this cost anything?" unless the document has a live bill; only while documents are released (otherwise spec 007's flow as is).
    - A refused date says why and keeps the dialog open; the task stays done.
    - The list row and the document say "Renewed? Enter the new expiry date" until a date is entered; a cancelled renewal says who cancelled it and offers "Create the renewal task again".
  - **Tests**:
    - E2E "010 AC-5.1 marking a renewal done asks Renewed until? and the document takes the new date".
    - "010 AC-5.2 a renewal whose document has a bill isn't asked Did this cost anything?; one without is".
    - "010 AC-5.3 after Skip, the list and the document ask for the new date, and it can be entered there".
    - "010 AC-5.6 a cancelled renewal says who cancelled it, and Create again puts a new task in the open pool".
    - "010 AC-5.7 Done from a reminder doesn't ask for the date, and the document asks for it".
  - **How to test manually** (preview link, House A):
    1. Mark Noam's passport's renewal task done: "Renewed until?" Enter a date a year later and save; "Did this cost anything?" follows: tap No. The passport shows the new date, the done task under past renewals, and no open task.
    2. Mark "Car insurance"'s renewal done (linked to a bill, T009; move its date inside the window first): after the date, no cost question.
    3. Mark another renewal done and tap Skip: its list row and page say "Renewed? Enter the new expiry date". Enter a date before the old one: refused. Enter a later one: saved.
    4. On a document with an open task, change the expiry date in its form to next year: the task is done, by you, with no questions.
    5. Cancel a renewal task: the document says it was cancelled and by whom. Tap "Create the renewal task again": a new task in the open pool.
  - **As built**: "Renewed until?" is a sheet from the bottom (tasks/[id]/RenewedDialog.tsx), like Decline's, since a dialog in the middle has no fields; it calls documents' `recordRenewalAction`. Skip, Escape and the close button all leave the date for the document to ask. Whether to ask about the cost is decided when "Mark done" is pressed, since saving a date can start the next task and change the page. The document's "Enter the new expiry date" and "Create the renewal task again" are in documents/[id]/RenewalActions.tsx; who cancelled comes from a new `cancelledBy` on tasks' `getRenewalTasks` (the one who deleted it, for a deleted task) and on `getDocument`. The list row keeps its words ("Renewed? Enter the new expiry date", "Renewal cancelled") and opens the document, where the date is entered. Tests: tests/e2e/renewals.spec.ts, with `expiryOf` and `cancelTaskIn` in tests/e2e/fixtures.ts.

---

## Phase 10: User Story 7 — Upcoming renewals on Today (P2)

**Goal**: Today shows what needs renewing.

**Independent test**: on a preview link with documents inside and outside their windows, compare Today's Renewals with Documents' "Renew soon" and "Expired"; finish them all and see the section hidden.

- [x] T021 [US7] Add `listUpcomingRenewals` and Today's Renewals section
  - **Blocked by**: T006, T008
  - **Covers**: AC-7.1, AC-7.2, AC-7.3, AC-7.4, AC-8.6 (Today part)
  - **Files**: src/modules/documents/queries/upcoming.ts (new), src/modules/documents/index.ts, src/app/(app)/(shell)/page.tsx and TodayRenewals.tsx (new), messages/he.json, messages/en.json, tests/integration/documents-list.test.ts, tests/e2e/today.spec.ts, tests/e2e/production/today.spec.ts
  - **Acceptance criteria**:
    - `listUpcomingRenewals` as in [contracts/documents-module.md](contracts/documents-module.md): "Renew soon" and "Expired" documents whose renewal isn't done, expired first, then soonest.
    - The section of [contracts/routes.md](contracts/routes.md) (`/`): right after "Coming up", in the second column from 1024 px; each row opening its document; hidden when empty or while documents aren't released.
    - A renewal task due within 2 days with no assignee is also in Today's open-pool section with "I'll take it", as any task (spec 008, with T003's words).
  - **Tests**:
    - Integration "010 AC-7.1 upcoming renewals are expired first, then soonest, and leave out done ones".
    - E2E "010 AC-7.1 Today lists renewals with who has each, opening the document", "010 AC-7.2 the section is hidden with no renewals", "010 AC-7.3 Renewals comes right after Coming up, in the second column on a computer", "010 AC-7.4 a renewal due in 2 days with no one on it is in the open-pool section with I'll take it".
    - Production e2e "010 AC-8.6 with documents off Today has no Renewals".
  - **How to test manually** (preview link, House A):
    1. Open Today: "Renewals" right after "Coming up", expired first, each with who has it or "open pool". Tap one: its document opens.
    2. On a full laptop window: Renewals in the second column.
    3. Finish (or delete) every document in the section: it's gone.
  - **As built**: `listUpcomingRenewals` is in src/modules/documents/queries/upcoming.ts; a document done without a new date ("Renewed? Enter the new expiry date") is left out, since its renewal is done and the document asks for the date. Each row is a `DocumentRow`, as in Documents, so "who has it" is the same chip ("<name> has it", "Open pool", "Renewal task on its way", "Renewal cancelled"). The e2e tests are in tests/e2e/shell/today.spec.ts, beside spec 008's, so they run on phones and computers; the production check is in tests/e2e/production/documents.spec.ts, and the page's switches are checked in documents/release-gate.test.ts (production has `tasks` off too, so Today shows no sections there at all).

---

## Phase 11: User Story 8 — Only the house's adults, erasure, and the switch (P1)

- [x] T022 [P] [US8] Add `documents.eraseMember` for the one erasure path, and the runbook step
  - **Blocked by**: T013
  - **Covers**: AC-8.5
  - **Files**: supabase/migrations/ (a `documents.erase_member` function, service role only, if built as notifications' is; next free number), src/modules/documents/commands/erase.ts (new), src/modules/documents/index.ts, tests/integration/documents-removal.test.ts (new), docs/runbooks/account-erasure.md ("What documents already does (spec 010)", beside notifications'), scripts/check-privileged-key.ts list if it names callers
  - **Acceptance criteria**:
    - Research R10: removes for good the person's own documents and snoozes, with their audit entries; answers every file path those documents ever had (current and from the audit log), for the caller to delete from the bucket with the service role. Other members' documents and snoozes are untouched; done renewal tasks stay (tasks' own erasure rules).
    - Not callable with a member's session.
    - Also lists the bucket's objects under `<house>/documents/<document id>/` for each of those documents: a file uploaded whose attaching then failed (the document deleted or made an ID document at that moment) is in neither `file_path` nor the audit log (found by T008–T019's review).
  - **Tests**:
    - Integration "010 AC-8.5 erasing a member removes their documents and snoozes for good and answers every file path they had", and leaves other members' documents, and done renewal tasks, in place.
    - A member's session calling it is refused.
  - **How to test manually**: `npm run test:integration -- documents-removal`: passes. Read the runbook's new section: it says what documents does and where it's tested.
  - **As built**: migration 0039_documents_erase_member.sql adds `documents.erase_member`, which refuses anyone but the service role (notifications' `called_by_job`, as `notifications.erase_member` does) and answers the paths as one sorted list; src/modules/documents/commands/erase.ts wraps it as `eraseMember(tx, memberId): { filePaths }`. Besides the person's own snoozes, it removes everyone's snoozes on the person's documents, which can't stay once the document is gone. scripts/check-privileged-key.ts names places, not callers, so it's unchanged. The erasure path that calls it, and deletes the files, comes with the privacy spec.

- [x] T023 [US8] Seed House A's documents, add Documents to the speed script, sweep access and the switch across spec 010, and update the docs
  - **Blocked by**: T009, T010, T011, T014, T016, T018, T020, T021, T022
  - **Covers**: AC-8.1, AC-8.4, AC-8.6
  - **Files**: scripts/seed-documents.ts (new) and scripts/seed.ts, scripts/seed.test.ts, tests/integration/seed.test.ts, tests/integration/documents-access.test.ts (new), tests/e2e/production/documents.spec.ts, scripts/measure-speed.ts and its test, src/app/(public)/privacy/page.tsx and messages (documents and their files in what Homi stores, if the page lists it), README.md (the seed's new data, the job), docs/architecture/architecture.md (change-log line if anything differs from the plan)
  - **Acceptance criteria**:
    - The seed of research R13: House A documents of every type in every state (renew soon taken, renew soon in the open pool with a snooze, later, expired, waiting for a new date, cancelled), one with a small generated PDF and one with a small generated photo, one linked to the seeded yearly car insurance bill, a kid's passport; House B one document. Made-up names, no ID-like numbers.
    - Every documents function and every new page and route refuses a caller outside the house, checked in the app (`requireMember`) and by row level security and the bucket's rules.
    - The production-mode release gate covers every item of AC-8.6 in one place.
    - `npm run measure:speed` measures Documents (SC-004).
  - **Tests**:
    - Integration "010 AC-8.1 no one outside the house can read or change its documents, snoozes or files, through any documents function".
    - E2E "010 AC-8.1 House B gets not found for House A's document and its file address".
    - "010 AC-8.4 a removed member's documents show as former member" (on the seeded data).
    - Production e2e "010 AC-8.6 with documents off there's no Documents, no document pages or files, no bill documents, no Renewals on Today or in settings".
    - seed.test.ts: the seed runs twice without duplicates, House B has one document. measure-speed's test lists Documents.
  - **How to test manually**:
    1. `npm run db:reset && npm run seed`, then `npm run dev`: as House A, Documents shows the seeded documents in all three groups, each state in words; the PDF and the photo open.
    2. Copy the PDF's address. Sign in as House B: Documents has its one document; the copied address and a House A document id answer "not found".
    3. `npm run test:e2e -- production`: passes.
  - **As built**: scripts/seed-documents.ts seeds House A's seven documents (Passport, Home insurance with Adult A's snooze, Car insurance with the PDF and the bill, Car test, Fridge warranty with the photo, Driving licence, Kid A's passport) and House B's Home insurance; the PDF is generated, the photo is a made-up picture committed as scripts/seed-files/example-photo.jpg (a script can't easily draw a JPEG), and both are stored after the seed's transaction commits. The seed's checks are in tests/integration/seed.test.ts (twice, no duplicates, every state, the bill and the stored PDF) and scripts/seed.test.ts (the PDF is whole). The sweep is tests/integration/documents-access.test.ts: a member of another house, a removed member and a login without a house, through every documents function, straight SQL and the bucket. The e2e tests for AC-8.1 and AC-8.4 are at the end of tests/e2e/documents.spec.ts; AC-8.4 makes its own house of two and has the adult leave, since the seed has no former member. The production gate is one test in tests/e2e/production/documents.spec.ts (the seeded bill's page included: money is off there too). The privacy page now lists documents and their erasure, as privacy.md already did. `npm run measure:speed` opens Documents and the seeded Car insurance.

---

## Phase 12: Release

- [x] T024 Release documents and renewals: run the quickstart and write specs/010-documents-renewals/release-notes.md
  - **Blocked by**: T023
  - **Covers**: none. This task checks SC-001–SC-008 on a preview and, after the owner turns the switch on, on production.
  - **Files**: specs/010-documents-renewals/release-notes.md (new), specs/010-documents-renewals/tasks.md
  - **Acceptance criteria**:
    - **Claude's checks:** `npm run check:ac` reports every criterion of spec 010 covered; `npm run measure:speed` on a preview gives Documents' times (SC-004), written in the notes, with the storage used by files (research R7).
    - **The notes** say what's new in plain language, what the owner turns on (`documents`; `tasks` and `notifications` already on), that files aren't in the nightly backup (plan item 5), and the new pre-production checks.
  - **Tests**: none new; the full suite passes.
  - **How to test manually**:
    1. Run [quickstart.md](quickstart.md), scenarios 1–5, on the preview link, in Hebrew and English, at phone size and laptop width.
    2. Read the release notes.
    3. After merging: turn on `documents` in production (release-switches runbook) and open Documents there (no checkbox; after merge). Do the new phone checks in your next pre-production round.
  - **As built (2026-12-22):** the notes are written, and `check:ac` covers 55 of 55. `measure:speed` wasn't run: `.env.local` has no `MEASURE_*` settings, so the notes say so and leave speed to the owner (as in spec 009). Storage at release is nil, since production has no documents yet. The quickstart now uses the seed's names (Kid A, "Car insurance", "Fridge warranty") instead of made-up ones.

---

## Dependencies and execution order

| Task | Blocked by |
| --- | --- |
| T001 tables, bucket, switch | — |
| T002 renewal tasks in tasks | — |
| T003 a renewal's words in task titles | T002 |
| T004 module skeleton, renewal rules | T001 |
| T005 documents commands, `getBillLinks` (US1) | T002, T004 |
| T006 documents queries (US3) | T005 |
| T007 `DocumentRow` (US3) | — |
| T008 Documents screens (US1) | T003, T006, T007 |
| T009 the bill link (US1) | T008 |
| T010 filters, wide screen (US3) | T008 |
| T011 edit, delete, restore (US6) | T008 |
| T012 `FileRow` | — |
| T013 file storage and route (US2) | T005 |
| T014 files on screen, ID documents (US2) | T011, T012, T013 |
| T015 `renewal_coming_up` type (US9) | T002 |
| T016 the job, "Renewal coming up" (US4) | T005, T015 |
| T017 snoozes in the module (US9) | T016 |
| T018 snooze buttons (US9) | T017 |
| T019 renewed, in the module (US5) | T006 |
| T020 "Renewed until?" screens (US5) | T008, T009, T019 |
| T021 Today (US7) | T006, T008 |
| T022 erasure (US8) | T013 |
| T023 seed, access sweep, switch (US8) | T009, T010, T011, T014, T016, T018, T020, T021, T022 |
| T024 release | T023 |

- Phase 2 must be merged before any documents screen.
- Migrations: T001 is 0035, T002 0036, T015 0037, T016 0038, and T022's (if any) the next free one. If another migration merges first, take the next free numbers (one already applied is never run again).
- T020 depends on T009 only so a linked bill can be checked for the cost question.

## Parallel opportunities

- **Any time:** T001, T002, T007 and T012 touch different files and need nothing.
- **After Phase 2:** the module (T005–T006) and the task-title words (T003) don't depend on each other.
- **After T008:** T009, T010 and T011 are separate parts of the screens; T013 (files on the server) and T015 (the notification type) don't need the screens at all.
- **After T016:** snoozes (T017–T018) and "Renewed" (T019–T020) don't depend on each other; either can go first. T021 (Today) and T022 (erasure) can go any time their blockers are in.

## Implementation strategy

- **MVP (US1 + US3):** T001–T010. Documents can be added, listed and filtered, and a document saved inside its window gets its renewal task.
- **Then changes and files (US6, US2):** T011–T014.
- **Then the renewal flow (US4, US9, US5):** T015–T020, the point of the spec: tasks appear on their own, everyone is told, and finishing one asks for the new date.
- **Then Today, erasure, the access sweep (US7, US8) and the release.**
- Nothing is visible in production until you turn on `documents`, so every merge is safe.
- **Batches:** about 40 manual checks per batch. A natural split is T001–T007, T008–T012, T013–T016, T017–T021, T022–T023; T024 goes alone.
