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
- **The repository is public.** Never write a secret anywhere in it: no passwords (test ones included), keys, tokens, connection strings or personal data, in code, seeds, tests, docs, commit messages or PR text. Configuration comes from `.env.local` (never committed) and provider secret settings; `.env.example` holds names only.
- **`main` is production-ready after every merge.** Unfinished features sit behind their release switch; follow the security baseline in `docs/architecture/architecture.md`.

## Workflow

- Spec Kit skills: `/speckit-specify`, `/speckit-clarify`, `/speckit-plan`, `/speckit-tasks`, `/speckit-analyze`, `/speckit-implement`, `/speckit-converge`.
- Stop for the product owner's approval after the spec and after the plan.
- One task per branch and pull request, following the per-task routine below.
- When behaviour or design changes, update the product or architecture document in the same pull request, with a change-log line. Record significant technical choices in `docs/architecture/decisions.md`.
- Explain changes in plain language. Prefer explicit, boring code over clever code.

## Per-task routine

Follow this for every task in a spec's `tasks.md`, one task at a time.

1. **Start only when the previous task is merged** (into the phase branch during the trial below). Check with `gh pr view <number> --json state` even if told it's merged. Never merge a pull request yourself unless the product owner says so for that pull request, and never work around the "Manual test checklist" check.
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

## Phase-branch trial (spec 005 only)

For spec 005 the product owner approves the spec, the plan and the final phase pull request, not each task (constitution, "Trial: phase branches"). After the plan is merged, the per-task routine above changes like this:

- **Start:** cut `005-shopping/phase` from fresh `main` once. Each task branches from the fresh phase branch (`git checkout 005-shopping/phase && git pull --ff-only && git checkout -b 005-shopping/<task>`), after the previous task's pull request is merged into it. The first task is writing `tasks.md`.
- **Pull requests** target the phase branch (`gh pr create --base 005-shopping/phase`), using the same template.
- **Before merging a task pull request**, all of these:
  1. CI is green.
  2. An independent review: a fresh agent with no context, given the diff, the task block, the spec and the constitution, asked for bugs and broken rules. Fix what it finds and add tests; anything left unfixed is explained in the pull request.
  3. A browser check: run each "How to test" step yourself in the built-in browser (a local run with the seeded test logins), write what you saw under the step, then tick it.
  Then merge with `gh pr merge --merge` and delete the task branch.
- **Decide alone and log** small choices the documents leave open (wording, layout, defaults) in `specs/005-shopping/decisions-for-you.md`: date, task, what you chose, why, how to change it.
- **Stop and ask** when product behaviour is missing from `docs/product/`, when a choice touches security, privacy, other houses or existing data, when a new dependency or service is needed, or when a check fails for a reason you can't fix. Meanwhile carry on with tasks that don't depend on the answer.
- **When `main` moves on**, merge it into the phase branch through a pull request, checked like a task.
- **Never merge the phase pull request into `main`.** Open it when the last task is merged: what the phase built, a link to every task pull request, one combined "How to test" checklist, a pointer to `decisions-for-you.md`, and a "What the checks missed" section for the owner's findings.

Dependabot opens pull requests for security fixes only (decision #52). They follow the same review: they need a "How to test" section added by hand before merging (see README, "Dependency updates"). Major updates we aren't ready for are closed and added to the `ignore` list in `.github/dependabot.yml`, with a decision-log entry.
