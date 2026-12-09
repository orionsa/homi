# Tasks: Public homepage and privacy page

**Input**: [spec.md](spec.md). Small enough for one task; no separate plan (product owner, 2026-12-09).

**Tests**: every acceptance criterion appears in the name of an automated test, with the spec number first (`"004 AC-1.1 …"`), except AC-3.1 below.

- [x] T001 Public homepage at `/`, privacy page at `/privacy`, and the erasure-by-email runbook
  - **Blocked by**: none
  - **Covers**: AC-1.1, AC-1.2, AC-2.1, AC-2.2, AC-2.3, AC-3.1
  - **Files**: src/proxy.ts (+ test: `/` shows `/welcome` to signed-out visitors; `/welcome` and `/privacy` public), src/app/(public)/welcome/page.tsx, src/app/(public)/privacy/page.tsx, src/lib/env.ts (`HOMI_CONTACT_EMAIL`, + test), .env.example, messages/he.json and en.json (`welcome`, `privacy`), tests/e2e/public-pages.spec.ts, existing end-to-end tests that expected `/` to redirect to sign-in, docs/runbooks/account-erasure.md, docs/runbooks/accounts-setup.md (3.4, 4.3), docs/product/privacy.md (change log), specs/001-foundation/contracts/environment.md and routes.md
  - **Acceptance criteria**: as in the spec.
  - **Tests**: unit `004 AC-1.1`, `004 AC-1.2`, `004 AC-2.1` (proxy) and `004 AC-2.3` (settings); end-to-end `004 AC-1.1`, `004 AC-1.2`, `004 AC-2.1`, `004 AC-2.2`.
  - **Manual-only exception (constitution IV)**: AC-3.1 is a written procedure for the product owner, carried out by hand in the Supabase dashboard; there's nothing in the app to test.
  - **How to test manually**: see the pull request.
