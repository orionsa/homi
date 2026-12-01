# Homi (הומי)

One app where a household manages its tasks, events, shopping and money. Mobile-first web app, Hebrew first, free to run.

> Status: planning complete, no app code yet. Milestone 1 (daily use) starts with its first spec.

## Where things are

| What | Where |
| --- | --- |
| Product: what the app does and why | [docs/product/00-overview.md](docs/product/00-overview.md) and one document per domain |
| Architecture: how it's built | [docs/architecture/architecture.md](docs/architecture/architecture.md) |
| Data model | [docs/architecture/data-model.md](docs/architecture/data-model.md) |
| Decisions and their reasons | [docs/architecture/decisions.md](docs/architecture/decisions.md) |
| UI component library | [docs/architecture/ui-components.md](docs/architecture/ui-components.md) |
| Project rules (constitution) | [.specify/memory/constitution.md](.specify/memory/constitution.md) |
| Feature specs, plans and tasks | `specs/<number>-<feature>/` |
| Our changes to Spec Kit (and what to do after upgrading it) | [.specify/customizations/README.md](.specify/customizations/README.md) |

## How work happens

Spec-driven, with [Spec Kit](https://github.com/github/spec-kit) 1.4.5:

1. `/speckit-specify` — the feature spec: user stories and acceptance criteria. Product owner approves.
2. `/speckit-plan` — the technical plan, checked against the constitution. Product owner approves.
3. `/speckit-tasks` — small tasks, each with blockers, acceptance criteria, tests and manual test steps.
4. `/speckit-implement` — one task per pull request.
5. Review: CI green, then the product owner runs the pull request's "How to test" checklist on the Vercel preview link before merging.

## Stack

Next.js (React, TypeScript) on Vercel · Supabase (Postgres, Google sign-in, storage, realtime, cron) · Tailwind + shadcn/ui · Zod · Vitest · Playwright. All on free tiers.

## Local development

Set up in milestone 1. Requirements: Node 24, Docker Desktop, the Supabase CLI. Instructions will be added here with the first code.

Configuration comes from a private `.env.local` file created from `.env.example`. It is never committed.

## Security

This repository is public. It contains no secrets: no passwords (not even for test users), keys or tokens. If you find one, treat it as leaked and report it to the maintainer. See the security baseline in [docs/architecture/architecture.md](docs/architecture/architecture.md#security-baseline).
