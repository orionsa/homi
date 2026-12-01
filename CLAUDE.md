# Instructions for Claude in this repository

Homi is a household app (tasks, events, shopping, money). The product owner is accountable for all code but cannot review every line, so clarity, small changes and manual-test checklists matter more than speed.

## Read first

- `.specify/memory/constitution.md` — the rules. They override everything else about how work is done.
- `docs/product/` — what the app does. Behaviour comes from here; never invent product behaviour. If a spec needs something the product docs don't say, ask.
- `docs/architecture/` — how it's built: architecture, data model, decisions, UI components.

## Non-negotiables (summary; details in the constitution)

- Modules in `src/modules/<module>/`; other code imports only `index.ts`. Each module touches only its own schema. Cross-module effects are direct calls, in one transaction when they must succeed together. No event bus.
- Soft delete only; audit columns and audit log on every table; `house_id` + RLS on every house table; money in integer agorot; times in UTC, interpreted in the house time zone.
- UI only from `@/ui`; logical start/end layout; all text through i18n (Hebrew default, English).
- Zod for every server input; types derived from Zod and generated database types.
- Every acceptance criterion has an automated test and a manual test step.
- Free tiers only. No new paid dependency, no new service without a decision-log entry.

## Workflow

- Spec Kit skills: `/speckit-specify`, `/speckit-clarify`, `/speckit-plan`, `/speckit-tasks`, `/speckit-analyze`, `/speckit-implement`, `/speckit-converge`.
- Stop for the product owner's approval after the spec and after the plan.
- One task per branch and pull request. The pull request uses `.github/pull_request_template.md`: what changed, why, and a "How to test" checklist.
- When behaviour or design changes, update the product or architecture document in the same pull request, with a change-log line. Record significant technical choices in `docs/architecture/decisions.md`.
- Explain changes in plain language. Prefer explicit, boring code over clever code.
