# Implementation Plan: Export money to Google Sheets

**Branch**: `011-sheets-export/plan` (planning); then each task or batch into `main` | **Date**: 2026-12-22 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/011-sheets-export/spec.md` (approved and merged 2026-12-22, PR #153, with every "default assumed" point accepted).

## Summary

Any adult can copy the house's money into their own Google Drive:
- **Export now** makes a new spreadsheet, with one tab per month, laid out like the old monthly sheets;
- **Keep it up to date** refreshes that same spreadsheet every night;
- **Homi tells the adult** when the copy can't be updated;
- **the delete-house screen** offers an export first.

**How:**

- **A new `google` module and schema** (research R1). It holds each adult's Google connection, the spreadsheets Homi made and their runs. Calendar sync (phase 2, item 2) will use the same module. This is a constitution amendment (3.1.0): principle II lists the modules.
- **Its own Google permission, separate from sign-in** (R2): only `drive.file`, which lets Homi see just the files it creates, plus the account's address. It's non-sensitive, so Google needs no review. A new "Homi Drive" client in the same Google project.
- **Previews pass Google's answer through the fixed test address** (R3), since Google needs exact return addresses. It's signed and tied to cookies, so a code can't be used by anyone else.
- **The refresh token is encrypted by Homi's server** (AES-256-GCM, R4). It sits in a table the signed-in role can't read, and the audit log records `[secret]`. It's emptied the moment a connection ends.
- **Five Google calls with plain `fetch`, no package** (R5), behind a small interface with a fake for tests (R13).
- **One write per export** (R6). A refresh replaces Homi's own tabs in one all-or-nothing update, found by a marker, so the adult's own tabs are safe.
- **The numbers come from the same function as the dashboard** (R7): finance adds one read, `getMonthsForExport`. It runs as the adult, so Row Level Security applies and someone who left reads nothing.
- **Export now finishes after the answer** (R8). The screen follows it.
- **An hourly job refreshes each spreadsheet once a night**, after 03:00 house time (R9). It sorts failures into "gone", "access lost" and "temporary" (told after 3 nights).
- **A new notification type**, "Google Sheets export" (R10).
- **Leaving, removal, disconnecting and erasure** end the connection in the same change (R11).
- **Behind a new `export` release switch.**

Decisions and their reasons: [research.md](research.md). Tables: [data-model.md](data-model.md). Addresses and settings: [contracts/routes.md](contracts/routes.md). Module functions: [contracts/google-module.md](contracts/google-module.md). The spreadsheet: [contracts/sheet-layout.md](contracts/sheet-layout.md). Manual tour: [quickstart.md](quickstart.md).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node 24, SQL (Postgres 17 on Supabase)

**Primary Dependencies**: unchanged: Next.js 16, React 19, Kysely + `postgres`, @supabase/ssr, next-intl 4, Tailwind 4 + shadcn/ui, Zod 4, `web-push`. **No new package.** Encryption uses Node's `crypto`; Google is called with `fetch`.

**Storage**:
- Supabase Postgres:
  - `google`: a new schema with four tables;
  - `notifications`: one type;
  - `platform`: one release switch.
- Migrations 0040–0043.
- No files, no bucket.

**External service (new)**: Google Sheets API and Google Drive API, free standard tier, no billing account (R14; decision #97).

**Testing**:
- Vitest: unit tests for the rules (layout, encryption, state, due, failure); integration tests against a fake Google server;
- pgTAP for policies, the token table's grants and its audit trigger;
- Playwright: phone profiles × he/en and desktop, with the fake Google's consent page;
- a production-mode release-gate test.

Test names start with `011 AC-x.y`.

**Target Platform**: as before: phones (installed app or browser) and computers, from 360 px wide.

**Project Type**: web application (single Next.js app, modular monolith)

**Performance Goals**:
- SC-002: for 3 years of money, Export now finishes in under 1 minute (one Google write);
- SC-003: every kept spreadsheet is refreshed once a night, after 03:00 house time, at most an hour late;
- the export screen opens within the speed targets (2 small queries).

**Constraints**:
- free tiers only;
- one new external service (Google APIs), with a decision-log entry;
- no secret in the repository;
- the refresh token never reaches a browser, a log or the audit log;
- backward-compatible migrations;
- `main` releasable after every merge;
- the app must start even when the Google settings aren't set yet.

**Scale/Scope**: 2–3 houses, a few adults each, at most one kept spreadsheet per adult. The scope is:
- 1 new screen, 2 route handlers, 3 actions;
- changes to Money settings, the delete-house screen, personal notification settings and the privacy page;
- 4 tables, 1 notification type, 1 job, 1 finance read.

## Constitution Check

*GATE: must pass before Phase 0 research. Re-checked after Phase 1 design.* (Constitution 3.0.0, amended to 3.1.0 in this PR.)

| Principle | How this plan complies | Status |
| --- | --- | --- |
| I. Product documents are the source of truth | Behaviour traces to 00-overview.md (data portability), finance.md, houses-and-members.md (export before deleting a house), notifications.md and privacy.md. This PR writes the spec's accepted defaults into finance.md (a new "Export to Google Sheets" section), notifications.md (the catalog row), privacy.md (Drive access) and 00-overview.md (a link), each with a change-log line. | Pass |
| II. Module boundaries | Everything new is in `src/modules/google` and its schema. Google calls finance (`getMonthsForExport`) and notifications (`enqueue`, `withdraw`) through their index files. Finance doesn't know about Google. The leave and remove actions call `google.releaseMember` next to `notifications.releaseMember`, in the same transaction. **Amendment 3.1.0** adds `google` to principle II's list. | Pass (with the amendment) |
| III. Data safety | All four tables are household tables with RLS, audit and soft-delete columns, own-member policies, and no hard delete except erasure. The token table has no grants to the signed-in role, and its audit entries record `[secret]`. Ending a connection empties the secret but keeps the row. Times are UTC; "03:00" is house time. Money is read in agorot and written as shekels to the agora. | Pass |
| IV. Every acceptance criterion tested | All 40 criteria map to tests named `011 AC-x.y` and to quickstart steps. The fake Google covers every Google answer, including refusal, trash, lost access, 429 and timeouts. Real Google is the owner's quickstart check on a preview; no criterion depends only on it. Nothing needs a real phone. | Pass |
| V. Simplicity and zero cost | No package. One external service, free with no billing account, recorded as decision #97. One hourly job. One Google write per export, three calls per refresh. | Pass |
| VI. Mobile-first, Hebrew-first, one design system | The export screen uses `@/ui` (`Card`, `Button`, `Checkbox` for "Keep it up to date", `Text`, `toast`, `Columns`). No new component is planned; if one turns out to be needed, it goes into `@/ui` and the gallery. Every text is in he and en, and so is the spreadsheet itself, right to left in Hebrew. | Pass |
| VII. Reviewable by a human | One task per pull request, or a batch when you call `/batch-tasks`. You test and merge each. | Pass |
| VIII. Public repository, production-ready | The `export` switch keeps production as it is now. Google's client secret and the token key live only in Vercel. The app starts without them, and the export screen then says it isn't set up. The fake Google's settings are refused in production. The service role is used only by the job and the erasure path, and the privileged-key check lists both. | Pass |

**Post-design re-check (after Phase 1):** Pass. Complexity Tracking lists the one structural change (the new module).

## Flagged for the owner

Points the spec doesn't settle, which this plan decides. Tell me if you want any of them otherwise.

1. **A new module, `google`, and constitution 3.1.0** (R1). Calendar sync will reuse it.
2. **Google's consent screen will say "Homi Drive"** and ask only to "see, edit, create and delete only the specific Google Drive files you use with this app", plus your email address (R2). No Google review is needed.
3. **On previews, Google's answer passes through the fixed test address** (R3). You need to be signed in to Vercel there too, which you always are when you open a preview.
4. **The other adults in the house don't see your Google account or your spreadsheets** (data-model.md: own-member policy). Each adult's export is their own.
5. **A refresh replaces Homi's tabs in full each night.** It can't merge edits made inside them; the About tab says so (R6, AC-3.4).
6. **The nightly refresh runs a little after 03:00 house time** (hourly job at minute 45), up to 20 spreadsheets an hour (R9).
7. **Disconnecting makes Homi forget the access; it doesn't ask Google to revoke it** (changed with the task list, 2026-12-25; the approved plan said it would). Google's revoke ends every client of the same project, the nightly backup's included (R4). For the same reason, **removing Homi in your Google account can also stop the backup** if that account holds it: test with a different Google account.
8. **Changing `GOOGLE_TOKEN_KEY` disconnects everyone**: each adult connects again. It's only needed if the key leaks (runbook).
9. **If a house is restored after deletion, its kept spreadsheets carry on refreshing** (R11).
10. **The tabs show today's category names**, also for past months, as Homi does (spec, edge cases).

## Project Structure

### Documentation (this feature)

```text
specs/011-sheets-export/
├── spec.md
├── plan.md                    # this file
├── research.md                # R1–R14
├── data-model.md              # google schema, the type, the switch, erasure
├── quickstart.md              # the manual tour
├── contracts/
│   ├── routes.md              # pages, Google round trip, actions, job, settings
│   ├── google-module.md       # the module's functions, GoogleClient, finance's read
│   └── sheet-layout.md        # the spreadsheet
├── checklists/requirements.md
└── tasks.md                   # /speckit-tasks
```

### Source Code (repository root)

New or changed in this spec:

```text
supabase/
├── migrations/0040_google.sql                  # schema, tables, grants, functions, token audit, switch
├── migrations/0041_sheets_export_notification.sql
├── migrations/0042_sheets_refresh_job.sql      # cron.schedule
├── migrations/0043_google_erase_member.sql
└── tests/google.test.sql                       # pgTAP: policies, grants, token audit, erasure

src/
├── lib/env.ts                                  # the Google settings; fake addresses refused in production
├── lib/release-switches.ts                     # FEATURES += "export"
├── lib/jobs/googleSheetsRefresh.ts, registry.ts
├── modules/google/                             # new: contract in contracts/google-module.md
│   ├── index.ts, schemas.ts, errors.ts
│   ├── rules/workbook.ts, token-crypto.ts, state.ts, due.ts, failure.ts (+ tests)
│   ├── client/google-client.ts, http.ts        # the interface and the real one
│   ├── commands/*.ts                           # connect, export, keep, disconnect, release, refresh, erase
│   └── queries/export-screen.ts
├── modules/finance/queries/getMonthsForExport.ts (+ test)
├── modules/notifications/rules/catalog.ts, messages.ts   # sheets_export_failed
├── app/google/connect/route.ts, callback/route.ts
├── app/(app)/(shell)/money/export/             # page, actions.ts, ExportPanel.tsx
├── app/(app)/(shell)/money/settings/page.tsx   # the row
├── app/(app)/(shell)/settings/house/DeleteHouse.tsx      # the offer
├── app/(app)/(shell)/members/actions.ts, profile/actions.ts  # google.releaseMember
└── app/(public)/privacy                         # the Drive paragraph (via messages)

messages/he.json, en.json                       # export.*, sheets.* (the spreadsheet's words), notifications.sheets_export_failed

tests/
├── fakes/google-server.ts                      # the fake Google (R13)
├── integration/google-*.test.ts, isolation.test.ts (+ google)
└── e2e/export.spec.ts, release-gate (production)

docs/
├── product/finance.md, notifications.md, privacy.md, 00-overview.md   # this PR
├── architecture/architecture.md, data-model.md, decisions.md (#97–#101)  # this PR
├── runbooks/accounts-setup.md                  # new part, with build step 3
└── runbooks/account-erasure.md                 # with the erasure task
.specify/memory/constitution.md                 # 3.1.0, this PR
.env.example                                    # the new names, with build step 3
```

**Structure Decision**: unchanged from spec 001, plus one module, `google`, added to the constitution's list.

## Build order (input for `/speckit-tasks`)

Each step is one or more task pull requests into `main` (or a batch, when you call `/batch-tasks`). Screens start at step 3, behind `export`.

1. **Database and rules** (data-model.md, R1, R4, R6, R9):
   - migration 0040, pgTAP (grants, own-member policies, the token audit), regenerated types, `export` in `FEATURES`;
   - the module's skeleton;
   - `token-crypto`, `state`, `due` and `failure` rules with unit tests;
   - isolation tests for the four tables.
2. **The money and the layout** (R7, sheet-layout.md):
   - `finance.getMonthsForExport` with integration tests: its totals equal `monthTotals` for every seeded month (SC-001);
   - `rules/workbook.ts` with unit tests on every row type, he and en.
3. **Connecting Google Drive** (US1 first half, R2, R3, R5, R13):
   - the fake Google server;
   - `GoogleClient` (real and fake);
   - `/google/connect` and `/google/callback`, with passing the code on in the test environment;
   - `connectDrive`, the export screen's connected state, Money settings' row, the settings in `env.ts` and `.env.example`;
   - **the accounts-setup runbook part, and your Google Cloud and Vercel setup**.
4. **Export now** (US1, US2, R8): `startExport`, `runExport`, the screen following a run, trashing a failed spreadsheet, "already running".
5. **Keep it up to date and the job** (US3, R9): migration 0042, `setKeepUpToDate`, `refreshDue`, the job and its registry entry, `replaceHomiTabs`.
6. **Failures and the notification** (US4, R10): migration 0041, the type and texts, the setting, the failure table, withdrawing.
7. **Leaving, disconnecting, deleting the house** (US5, US6 part, R11): `disconnectDrive`, `releaseMember` in the leave and remove actions, the delete-house offer, skipping deleted houses.
8. **Erasure, privacy, isolation and the switch** (US6):
   - migration 0043, `eraseMember` and the runbook section;
   - the privacy page text;
   - the full role and isolation sweep, and SC-005's check that the token appears in no response, log or page;
   - the production-mode release gate.
9. **Release:** you run the quickstart on a preview with real Google, and turn on `export` in production.

Steps 1–2 need nothing from you. Step 3 needs your Google Cloud and Vercel setup to try real Google on its preview. Its automated tests use the fake, so it can be built first. Steps 5–6 need step 4. Step 7 needs step 3.

## Owner actions (things only you can do)

| When | What | Guide |
| --- | --- | --- |
| This PR | Approve the plan, including flagged points 1–10, the product-doc changes and constitution 3.1.0. | This PR |
| Step 3 | In Google Cloud: turn on the Sheets and Drive APIs, add `openid` and `email` to the consent screen's scopes, and create the "Homi Drive" client with its three return addresses. In Vercel: add `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET` and `GOOGLE_TOKEN_KEY` (a different key for Production and for Preview). | research R12; the accounts-setup runbook's new part |
| Each task or batch | Run its "How to test" on the preview, then merge. | The pull request |
| Step 9 | Run the quickstart on a preview with your own Google account, then turn on `export` in production. | quickstart.md, release-switches runbook |

## Risks

| Risk | Mitigation |
| --- | --- |
| The refresh token leaks | Encrypted with a key outside the database. A table the signed-in role can't read. `[secret]` in the audit log. Emptied when a connection ends. Tests look for it in responses, logs and pages (SC-005). |
| Someone attaches their Google account to another person's Homi | `state` is signed and tied to an HTTP-only cookie set when connecting; PKCE; codes passed on only to the project's own previews on the test environment (R3). |
| Exported numbers differ from Homi's | The totals come from `monthTotals`, the dashboard's own function. Tests compare every seeded month to the agora (SC-001). |
| A refresh breaks the adult's own work | Only tabs with Homi's marker are replaced, in one all-or-nothing update (R6). Tests keep a user tab and a renamed Homi tab. |
| A copy stops quietly | Failures sorted three ways. "Gone" and "access lost" are told at once, "temporary" after 3 nights. The screen shows the last result (SC-004). |
| Google's limits | One write per export, three calls per refresh, 20 spreadsheets an hour; back-off on 429 (R6, R9). |
| A merge breaks production before the settings exist | The app starts without the Google settings, the `export` switch hides everything, and the release-gate test runs in production mode. |

## Complexity Tracking

| Change | Why needed | Simpler alternative rejected because |
| --- | --- | --- |
| A seventh module, `google` (constitution 3.1.0) | Google credentials and network code belong to none of the six modules, and Calendar sync needs the same connection. | Putting it in `finance`: finance would hold credentials and Google calls, and `tasks` would need a second copy for Calendar sync. |
