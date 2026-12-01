# Decision log

Every significant technical decision, newest last, with its reason. A decision is changed by adding a new entry that replaces it, never by editing history.

| # | Date | Decision | Why | Alternatives considered |
| --- | --- | --- | --- | --- |
| 1 | 2026-11-30 | Postgres as the database | The data is relational (houses, members, tasks, expenses grouped and summed for reports). | Document database (Firebase): harder finance reports. |
| 2 | 2026-11-30 | Managed services only, no self-run server | 2–3 families depend on it; zero budget; no upkeep (patches, crashes, monitoring). | Renting a server (VPS). |
| 3 | 2026-11-30 | Supabase (Free) for database, sign-in, storage, realtime and scheduled jobs | One service covers every backend need at zero cost; it's plain Postgres, so lock-in is low. | Neon + Auth.js + Cloudflare R2 + a scheduler: free but 4–5 services to wire and understand. |
| 4 | 2026-11-30 | Next.js on Vercel (Hobby) for screens and server code | React and Node are already familiar; free; a preview link for every change supports manual review. | Logic in Supabase Edge Functions (Deno) and SQL functions: less familiar, harder to test and review, still needs a separate host for the screens. |
| 5 | 2026-11-30 | Modular monolith, not microservices | Reliability and zero cost come first. Free hosting for long-running services and brokers is scarce and fragile. Strict module boundaries keep the option to extract a service later. | Microservices with an event bus (practice-driven). |
| 6 | 2026-11-30 | Direct calls between modules, no event bus | In one app and one database, calling a public function inside the same transaction is simpler and safer (both changes commit or neither does). | Generic outbox and domain events: delay and moving parts with no technical benefit here. |
| 7 | 2026-11-30 | One queue, for notifications only | Push sending is an external call that can fail, must not be lost, must not fire for rolled-back changes, and must respect quiet hours. The notifications table doubles as the queue and the in-app list. | Sending inline (lost on crash, sent on rollback); a separate notifications service (Deno, no benefit without the practice goal). |
| 8 | 2026-11-30 | Supabase Cron calls the app's job endpoints | Vercel Hobby only runs daily cron jobs; reminders need every-minute checks. Keeps all logic in one Node codebase. | GitHub Actions schedules (minimum 5 minutes, less reliable); Edge Functions (Deno). |
| 9 | 2026-11-30 | Money as integer agorot | Floating point rounds badly; money must be exact. | `numeric` (exact but easy to mix with floats in JS). |
| 10 | 2026-11-30 | Soft delete and audit log everywhere | Product rule: nothing is ever permanently deleted; "who changed what" is visible. | Hard delete with backups. |
| 11 | 2026-11-30 | One repository, no monorepo tooling | Only one deployable app; types are shared by import. | Turborepo / pnpm workspaces. |
| 12 | 2026-11-30 | Types from two sources: generated database types and Zod schemas | Nothing written twice; runtime validation and compile-time types can't drift. | Hand-written types. |
| 13 | 2026-11-30 | Spec Kit 1.4.5 for spec-driven development | Structured spec → plan → tasks flow built for AI coding agents; tasks template adjusted (as a project override) so each task lists blockers, acceptance criteria and manual test steps. See `.specify/customizations/README.md`. | Hand-rolled spec folders; GitHub Issues only. |
| 14 | 2026-11-30 | Email + password test users locally and on previews; Google sign-in in production | Fast, offline local development without Google; Google still testable on previews. | Google sign-in everywhere. |
| 15 | 2026-11-30 | shadcn/ui on Tailwind CSS, wrapped in our own `src/ui` library | Components are copied into the repo (owned and readable), built on accessible Radix primitives, themeable with CSS variables (house accent colour, dark mode). See [ui-components.md](ui-components.md). | MUI, Chakra, Mantine: heavier, harder to theme per house, less control over RTL. |
| 16 | 2026-11-30 | Nightly `pg_dump` backup via GitHub Actions | Supabase Free has no automatic backups; soft delete doesn't protect against database loss. | Supabase Pro ($25/month) daily backups. |
