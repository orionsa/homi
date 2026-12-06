# Quickstart: validating Foundation

How to prove this feature works, locally and on a preview link. Each scenario lists the acceptance criteria it covers. Commands are defined during implementation; names here are the contract.

## Prerequisites

- Node 24, Docker Desktop running, gitleaks and age (`brew install gitleaks age`). The Supabase CLI is installed by `npm install` (decision #30).
- A clone of the repository. No accounts are needed for local work.

## Local setup (AC-2.6, AC-7.2)

```bash
npm install
```

```bash
npm run setup:local
```

Starts local Supabase, writes `.env.local` (local keys plus generated test-user password), applies migrations and seeds the test users.

```bash
npm run dev
```

**Expect:** the app at `http://localhost:3000` redirects to `/sign-in`. `.env.local` exists and is ignored by git (`git status` doesn't show it). Deleting `.env.local` and running `npm run dev` stops with a message naming the missing settings.

Reset local data at any time:

```bash
npm run db:reset
```

## Scenario 1: sign in, language, theme, sign out (AC-1.1 to AC-1.9)

1. Open `http://localhost:3000/profile` while signed out. **Expect** `/sign-in?next=/profile`.
2. Sign in as `adult.a@example.com` with the password from `.env.local`. **Expect** to land on `/profile`.
3. Open `/`. **Expect** Hebrew, right-to-left, "Test House A", "Adult A" with avatar.
4. In Profile, switch to English. **Expect** an immediate change to English, left-to-right. Sign out, sign in again. **Expect** English.
5. Switch theme to Dark, then Follow device; toggle the OS dark mode. **Expect** the app follows without reload.
6. Sign in as `nohouse@example.com`. **Expect** only the "not part of a house yet" screen.
7. Sign out, press Back. **Expect** the sign-in screen, not the home screen.

## Scenario 2: data rules (AC-5.1 to AC-5.4)

```bash
npm run test:db
```

```bash
npm run test:integration
```

**Expect** all to pass, including:
- isolation tests (house A member can't read, change, delete or restore house B records)
- soft delete and restore
- audit entries
- the convention test

To see the convention test catch a mistake: add a migration creating a household table without calling `platform.enable_household_table`, run `npm run test:db`, **expect** a failure naming the table, then remove the migration.

## Scenario 3: components and gallery (AC-3.1 to AC-3.7)

Open `http://localhost:3000/dev/ui` on a phone-sized window. Switch language, theme and each of the 6 palettes with the buttons at the top (each choice reloads the page with it in the address, for example `/dev/ui?lang=en&theme=dark&palette=rose`). **Expect** every component in every state to render correctly, with no clipping or wrong mirroring.

```bash
npm run test:e2e -- --grep gallery
```

**Expect** the accessibility, tap-size and direction checks to pass.

## Scenario 4: checks catch problems (AC-2.1, AC-2.5, AC-7.1, AC-7.3)

```bash
npm run check
```

Runs the same steps as CI: secrets, audit, lint, types, boundaries, unit, db, integration, e2e, build.

**Expect** all to pass. Then, one at a time on a scratch branch:
- **A boundary violation:** import a module's internal file from outside it. **Expect** `npm run check:boundaries` to fail and name the file.
- **A fake secret:** add a string shaped like an API key. **Expect** `npm run check:secrets` to fail, naming file and line, without printing the value.

Discard the scratch branch afterwards.

## Scenario 5: production build behaviour (AC-7.4 to AC-7.7, AC-3.5)

```bash
npm run build && HOMI_ENV=production npm run start
```

Run it against local Supabase with production mode. **Expect:**
- `/dev/ui` → page not found
- the sign-in screen shows only Google
- response headers include the CSP, HSTS, nosniff, referrer and permissions policies
- a forced error page shows a friendly translated message with no stack trace

## Scenario 6: preview link (AC-2.1 to AC-2.4, AC-7.9)

On a pull request:
- **Expect** separate check results for each step and a "Manual test checklist" check that fails until the How to test boxes are ticked.
- **Expect** a Vercel preview link. Opening it in a private window (not signed in to Vercel) is refused.
- Signed in to Vercel, sign in to the app as a test user with the test password from your password manager.

## Scenario 7: install (AC-4.1 to AC-4.3)

On an iPhone (Safari → Share → Add to Home Screen) and an Android phone (Chrome → Install app), using the preview link. **Expect** the Homi name and icon, and full-screen launch.

## Scenario 8: backup and restore (AC-6.1 to AC-6.4)

Production only, after the accounts are set up. Run the "Backup" workflow by hand in GitHub Actions. **Expect:**
- a new `.age` file in the Drive folder, and no backup content in the workflow log or artifacts
- following `docs/runbooks/restore-backup.md` with the private key restores into a scratch database with matching row counts
- temporarily breaking the Drive credential makes the run fail and GitHub emails the owner

## Scenario 9: acceptance coverage (SC-008)

```bash
npm run check:ac
```

**Expect** "Every criterion is covered.": every AC id from `spec.md` appears in at least one automated test name, and the one manual-only exception (AC-6.4, receiving GitHub's failure email) is listed with its reason.
