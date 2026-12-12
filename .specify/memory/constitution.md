# Homi Constitution

Homi (הומי) is a mobile-first web app where a household manages its tasks, events, shopping and money in one place. This constitution holds the rules every spec, plan, task and code change must follow. Product behaviour lives in `docs/product/`; technical design lives in `docs/architecture/`.

## Core Principles

### I. Product documents are the source of truth for behaviour

- Every feature spec traces back to a section of `docs/product/`. A spec may refine product behaviour, never contradict it silently.
- A change that alters agreed behaviour updates the relevant product document in the same pull request, with a line in that document's change log.
- Each fact lives in exactly one document. Other documents link to it instead of repeating it.

### II. Module boundaries (NON-NEGOTIABLE)

- Business code lives in modules under `src/modules/<module>/`: `identity`, `tasks`, `finance`, `shopping`, `documents`, `notifications`.
- Each module owns one Postgres schema. No module reads or writes another module's tables.
- A module is used by other code only through its public entry file (`src/modules/<module>/index.ts`). Importing another module's internal files is forbidden and enforced by lint.
- Cross-module effects are direct calls to public functions, inside one database transaction when they must succeed or fail together. No event bus, message broker or "events for their own sake": a queue is added only where there is a concrete technical need (today, only outgoing notifications).

### III. Data safety

- **Soft delete.** Everyday deleting never removes rows. Deleting sets `deleted_at` and `deleted_by`; deleted items can be restored.
- **Account erasure is the one exception.** When a person erases their account (`docs/product/privacy.md`), their personal data is removed for good: rows only they need are physically deleted, and shared rows and audit entries that stay are anonymised. Erasure runs only through one documented, tested path, never as an ordinary delete.
- **Audit.** Every table carries `created_by` / `updated_by`, and changes are recorded in the shared audit log.
- **House isolation.** Every business row carries `house_id`. Isolation is enforced twice: in module code, and by Row Level Security on every table.
- **Money** is stored as integer agorot (₪12.50 → `1250`). Floating-point money is forbidden.
- **Time** is stored in UTC and interpreted in the house's time zone (default `Asia/Jerusalem`). "This month" is a calendar month in that zone.

### IV. Every acceptance criterion is tested

- Each acceptance criterion in a spec maps to at least one automated test (unit, integration or end-to-end) and to a manual test step.
- **Manual-only exception:** a criterion that genuinely cannot be automated (it depends on a real device or an outside service's behaviour, such as receiving an email) may be verified manually only, if its task states why automation is impossible and adds the closest automated check available. The acceptance-coverage check lists every such exception; any criterion neither tested nor listed fails it.
- Tests are written as part of the task that implements the behaviour, not later.
- Integration tests prove house isolation for every new table that holds house data.
- A pull request into `main` merges only when CI is green **and** the product owner has run its manual test steps on the preview deployment.
- **Phase-branch trial:** a task pull request into a phase branch merges when CI is green and Claude's own checks have passed (see Development Workflow); the product owner runs every task's manual test steps on the phase pull request into `main`.

### V. Simplicity and zero cost

- Phase 1 runs on free tiers only (Vercel Hobby, Supabase Free, GitHub). No change may introduce a paid dependency.
- No infrastructure, abstraction or library without a present need. "We might need it later" is not a need.
- Prefer boring, well-known tools. Every significant technical choice is recorded with its reason in `docs/architecture/decisions.md`.

### VI. Mobile-first, Hebrew-first, one design system

- Screens are designed for a phone held in one hand first, then scaled up to a real layout on computers: Homi is mobile-first, not phone-only.
- Hebrew (right-to-left) is the default language; English (left-to-right) is supported per user. All user-facing text goes through i18n; no hard-coded strings.
- Layout uses logical directions (start/end), never left/right.
- All UI is built from the shared component library in `src/ui/`. Screens do not restyle primitives ad hoc; a missing variant is added to the library.

### VII. Reviewable by a human

- One task per pull request, kept small enough to review in one sitting. In the phase-branch trial, the phase pull request into `main` gathers a spec's task pull requests and links to each one.
- Every pull request explains what changed and why, in plain language, and includes a "How to test" checklist derived from the task's acceptance criteria.
- Code favours clarity over cleverness: explicit names, no hidden magic, comments where intent is not obvious.

### VIII. Public repository, production-ready at all times (NON-NEGOTIABLE)

- The repository is treated as public. **No secret ever enters it**: no passwords (including test users'), keys, tokens, connection strings or personal data, in code, seed files, docs, tests or commit history.
- Configuration comes from environment variables: `.env` files locally (never committed), and the hosting providers' secret settings for test and production. `.env.example` lists variable names with empty or obviously fake values only.
- `main` is always releasable and deploys to production on every merge. Work that isn't finished and approved is hidden in production behind a release switch, so production never shows half-built features.
- Every change meets the security baseline: least-privilege keys, house isolation, input validation, safe error messages (no internals exposed), secure HTTP headers, rate-limited sign-in, no debug or developer pages in production, and no personal data in logs.
- Automated checks fail on any committed secret and on known-vulnerable dependencies; dependency updates are proposed automatically.
- Backups are encrypted so that only the product owner can decrypt them, and are never stored in the repository or anywhere public.

## Technical Constraints

- **Stack:** Next.js (App Router) with React and TypeScript (strict mode), hosted on Vercel. Supabase for Postgres, Google sign-in, storage, realtime and scheduled jobs.
- **Validation:** every server input is validated with Zod; TypeScript types are derived from Zod schemas and from generated database types, never written twice.
- **Secrets:** never committed (principle VIII). The Supabase service-role key is used only in server code and only where Row Level Security must be bypassed (scheduled jobs).
- **Free-tier limits:** photos are resized on the device before upload (target under 300 KB); the database must have a nightly backup outside Supabase before real data is stored.
- **Testing:** Vitest for unit and integration tests, Playwright for end-to-end tests at phone and desktop size. Local development runs Supabase in Docker with seeded test users.

## Development Workflow

1. **Spec** (`/speckit-specify`): what and why, user stories, acceptance criteria, out of scope. Approved by the product owner before planning.
2. **Plan** (`/speckit-plan`): how — tables, functions, screens, risks — checked against this constitution. Approved before tasks.
3. **Tasks** (`/speckit-tasks`): small ordered tasks; each lists what it is blocked by, the acceptance criteria it covers, its tests and its manual test steps.
4. **Implement** one task at a time on its own branch (`<feature-number>-<short-name>/<task-id>`), opened as a pull request against `main`.
5. **Review:** CI must pass; the product owner runs the "How to test" checklist on the Vercel preview link, then approves. Only then is it merged.

### Trial: phase branches (spec 005 only)

The product owner wants to step back from approving every task. For spec 005 (shopping lists) the review moves from each task to the whole phase. The trial ends when the phase pull request is merged; the owner then keeps it, changes it or goes back to step 5, recorded in `docs/architecture/decisions.md`.

- The spec and the plan still need the product owner's approval, as in steps 1 and 2.
- After the plan, a **phase branch** (`<feature-number>-<short-name>/phase`) is cut from `main`. Each task, including writing `tasks.md`, is a pull request into the phase branch, one at a time.
- **Claude merges a task pull request** only when all of these hold: CI is green; an independent review (a fresh agent with no memory of the work, given the diff, the task, the spec and this constitution) found nothing left unfixed, or each remaining point is explained in the pull request; and Claude ran each "How to test" step in a browser, wrote down what it saw, and ticked it.
- Claude stops and asks the product owner, instead of deciding, when product behaviour is missing from the product documents, when a choice affects security, privacy, other houses or existing data, when a new dependency or service is needed, or when a check fails for a reason it can't fix.
- Smaller choices Claude makes on its own (wording, layout, defaults the documents leave open) go in `specs/<feature>/decisions-for-you.md`: what was chosen, why, and how to change it.
- When `main` moves on, it is merged into the phase branch through a pull request like any other.
- The **phase pull request** into `main` follows step 5: the product owner runs one combined "How to test" checklist on its preview link, reads `decisions-for-you.md`, and merges. It also records what the owner found that the automated checks, the review and the browser checks missed: that is how the trial is judged.

**Definition of done for a task:** code, tests and docs updated; CI green (including secret and dependency scans); manual test steps passed on the preview; product or architecture documents updated if behaviour or design changed; anything unfinished is behind a release switch, so merging is safe for production.

## Governance

- This constitution overrides any other practice. Product documents decide behaviour; this constitution decides how work is done.
- Amendments are made by pull request, with a version bump (major: a principle removed or redefined; minor: a principle or section added; patch: clarification) and a dated entry below.
- Every plan includes a constitution check; any deviation must be justified in the plan and approved by the product owner.

**Version**: 2.2.0 | **Ratified**: 2026-11-30 | **Last Amended**: 2026-12-12

### Amendment log

- 1.0.0 (2026-11-30): First version.
- 1.1.0 (2026-12-01): Added principle VIII (public repository, no secrets, production-ready at all times, security baseline, encrypted private backups).
- 1.2.0 (2026-12-01): Principle IV: added the manual-only exception for criteria that cannot be automated, with a stated reason, a closest automated check, and listing in the coverage check.
- 2.0.0 (2026-12-03): Principle III redefined: soft delete for everyday deleting, with account erasure as the one exception (permanent removal of a person's data, anonymising what stays shared), run only through one documented, tested path. Product owner's decision; see decision #39.
- 2.1.0 (2026-12-11): Principle VI: screens are scaled up to a real layout on computers (mobile-first, not phone-only); end-to-end tests run at phone and desktop size. Product owner's decision after the first money test; see spec 006.
- 2.2.0 (2026-12-12): Added the phase-branch trial for spec 005: Claude merges task pull requests into a phase branch after CI, an independent review and its own browser check; the product owner approves the spec, the plan and the phase pull request into `main`. Principles IV and VII point to it. Product owner's decision; see decision #67.
