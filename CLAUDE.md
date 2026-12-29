# Instructions for Claude in this repository

Homi is a household app (tasks, events, shopping, money). The product owner is accountable for all code but cannot review every line, so clarity, small changes and manual-test checklists matter more than speed.

## Read first

- `.specify/memory/constitution.md` — the rules. They override everything else about how work is done.
- `docs/product/` — what the app does. Behaviour comes from here; never invent product behaviour. If a spec needs something the product docs don't say, ask.
- `docs/architecture/` — how it's built: architecture, data model, decisions, UI components.

## Non-negotiables (summary; details in the constitution)

- Modules in `src/modules/<module>/`; other code imports only `index.ts`. Each module touches only its own schema. Cross-module effects are direct calls, in one transaction when they must succeed together. No event bus.
- Soft delete (account erasure is the one exception); audit columns and audit log on every table; `house_id` + RLS on every house table; money in integer agorot; times in UTC, interpreted in the house time zone.
- UI only from `@/ui`; logical start/end layout; all text through i18n (Hebrew default, English).
- Zod for every server input; types derived from Zod and generated database types.
- Every acceptance criterion has an automated test and a manual test step.
- Free tiers only. No new paid dependency, no new service without a decision-log entry.
- **Vercel's free processor time is a budget; going over it takes the whole app down** (it happened on 2026-12-29). Before adding a scheduled job, polling, a webhook or work in `src/proxy.ts`, follow "Processor-time budget" in `docs/architecture/architecture.md` and state the calls per day in the plan and the pull request.
- **The repository is public.** Never write a secret anywhere in it: no passwords (test ones included), keys, tokens, connection strings or personal data, in code, seeds, tests, docs, commit messages or PR text. Configuration comes from `.env.local` (never committed) and provider secret settings; `.env.example` holds names only.
- **`main` is production-ready after every merge.** Unfinished features sit behind their release switch; follow the security baseline in `docs/architecture/architecture.md`.

## Workflow

- Spec Kit skills: `/speckit-specify`, `/speckit-clarify`, `/speckit-plan`, `/speckit-tasks`, `/speckit-analyze`, `/speckit-implement`, `/speckit-converge`. `/batch-tasks` builds several tasks in one pull request, only when the product owner calls it.
- Stop for the product owner's approval after the spec and after the plan.
- One task per branch and pull request, following the per-task routine below. When the product owner calls `/batch-tasks`, the next ready tasks go in one pull request instead (`.claude/skills/batch-tasks/`): the same routine for each task, one commit each, one combined "How to test".
- When behaviour or design changes, update the product or architecture document in the same pull request, with a change-log line. Record significant technical choices in `docs/architecture/decisions.md`.
- Explain changes in plain language. Prefer explicit, boring code over clever code.

## Per-task routine

Follow this for every task in a spec's `tasks.md`, one task at a time.

1. **Start only when the previous task or batch is merged.** Check with `gh pr view <number> --json state` even if told it's merged. Never merge a pull request yourself unless the product owner says so for that pull request, and never work around the "Manual test checklist" check.
2. **Branch from fresh `main`:** `git checkout main && git pull --ff-only && git checkout -b <spec>/<task>` (for example `001-foundation/T007`). Non-task changes use a short descriptive branch (for example `docs/...`).
3. **Read the task's block in `tasks.md`** (Blocked by, Covers, Files, Acceptance criteria, Tests, How to test manually) and the spec, plan, research and contract sections it cites. If something it needs isn't decided anywhere, ask; don't invent it.
4. **Implement with tests in the same change.** Every acceptance criterion the task covers gets a test whose name starts with its id (for example `"AC-2.5 boundary check names the offending file"`). If you deviate from the task's file list or approach, update the task block to match what was built.
5. **New dependencies:** pin an exact version (`--save-exact`) published at least 14 days ago (`.npmrc` enforces `min-release-age=14`); prefer what the plan and research already chose. Pin GitHub Actions to a full commit SHA with the version in a comment. Run `npm audit --audit-level=high`.
6. **Run `npm run check` before committing.** Locally the build needs settings; without a `.env.local`, use the placeholder values from the `build` job in `.github/workflows/ci.yml`. gitleaks is optional locally (the scan is skipped with a note when it's missing) and always runs in CI.
7. **Tick the task** (`- [x]`) in `tasks.md`, and update docs in the same pull request: README for new commands, architecture with a change-log line, `decisions.md` for significant choices.
8. **Commit** with a message that starts with the task id and explains what and why in plain language, ending with the attribution line.
9. **Push and open the pull request** with `gh pr create`, using the template:
   - **What changed and why**, in plain language, for someone who won't read every line.
   - **How to test**: steps the product owner can actually do and tick (commands to run, what to see, how to undo). Every checkbox there must be tickable before merge; write optional or after-merge steps without a checkbox, or the checklist check can't pass. Say whether a preview link is needed.
   - **Checklist**: tick what's true, with a short note for items that don't apply.
10. **After opening it**, check its status once. Don't poll CI or schedule checks; report what's done, what's not verified, and what the product owner needs to do.

## Phone-only checks

Phone features are built in full in their tasks, with their automated tests, as always; only the owner's manual check on a real phone waits. The product owner tests on a laptop, using dev tools for phone screen sizes. A manual check that needs a **real phone or the installed app** goes in [`docs/pre-production-checks.md`](docs/pre-production-checks.md), added in the same pull request with the spec, task, pull request and release switch. Examples: the camera or camera roll, the share sheet, which keyboard opens, installing, how the installed app behaves (full screen, status bar, home indicator), signing in from it, coming back after the screen was locked, notifications. The pull request's "How to test" then mentions it without a checkbox ("Added to pre-production checks: …") and tests the same feature in a way a laptop can (for example choosing a file instead of taking a photo). How a screen looks at phone size isn't a phone-only check: dev tools cover it. The owner does the whole list in one round on production, and the fixes come in one session.

## Batches (`/batch-tasks`)

Only when the product owner calls `/batch-tasks`, the next ready tasks of a spec go in one pull request into `main` (constitution, step 4; decision #72). The skill in `.claude/skills/batch-tasks/` says how many fit (about 40 manual checks, stopping before anything that needs the owner first, and before a release task) and how the pull request looks. Each task still follows the routine above, with one commit per task; the branch is `<spec>/<first>-<last>`, and the pull request has one combined "How to test". The owner tests and merges it; never merge it yourself.

Dependabot opens pull requests for security fixes only (decision #52). They follow the same review: they need a "How to test" section added by hand before merging (see README, "Dependency updates"). Major updates we aren't ready for are closed and added to the `ignore` list in `.github/dependabot.yml`, with a decision-log entry.
