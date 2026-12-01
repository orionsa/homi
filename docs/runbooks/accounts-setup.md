# Accounts and repository setup

One-time setup that only the product owner can do. It creates every account and setting the app needs, all on free plans. It's split into parts you can do separately; each part says which task first needs it, so nothing has to be done before it's useful.

The list of every setting and where it lives is the source of truth: [specs/001-foundation/contracts/environment.md](../../specs/001-foundation/contracts/environment.md). This guide tells you how to create each value and where to put it.

## Change log

- 2026-12-01: First version (task T001).

## Ground rules

- **Never put a secret in the repository**, a pull request, an issue, a commit message or a chat. Secrets go only into: your password manager, Vercel's environment variables, GitHub's Actions secrets, or Supabase's own settings.
- **Keep every secret in your password manager first**, in one entry or folder named "Homi", then copy it to where it's used.
- **Screen and button names** are as of December 2026. If a label differs, use the closest match and mention it, so this guide can be updated.

## Overview: what's needed, and when

| Part | What you end up with | First needed by |
| --- | --- | --- |
| [1. GitHub](#1-github) | Repository settings, Actions secrets, later public with protections | 1.1 now; 1.3 when going public; 1.4 as each task asks |
| [2. Supabase](#2-supabase-two-projects) | Projects `homi-test` and `homi-prod` | T023 |
| [3. Google sign-in](#3-google-sign-in) | OAuth client for "Continue with Google" | Production release (T039); optional on test |
| [4. Vercel](#4-vercel) | The app hosted, with protected previews | T023 |
| [5. Generated secrets](#5-generated-secrets) | Test-user password, job secrets | T023 |
| [6. Backups](#6-backups) | Encryption keys and the Drive folder | T036 |
| [7. Going public](#7-going-public) | The final checklist before changing visibility | When you decide |

---

## 1. GitHub

### 1.1 Commit email (done)

This repository already commits with your private GitHub address. On any new clone of it, run this once, inside the clone:

```bash
git config user.email "24680191+orionsa@users.noreply.github.com"
```

Your global git settings and work repositories are not affected.

### 1.2 Account email privacy (done)

GitHub → Settings → Emails → **Keep my email addresses private** is on, so merges made on github.com use the private address too. Leave **Block command line pushes that expose my email** off, so your work repositories are unaffected.

### 1.3 Security features (when the repository is public)

On GitHub's free plan these work only on public repositories. Turn them on as part of [7. Going public](#7-going-public).

Repository → **Settings → Advanced Security** (sometimes labelled **Code security**):

- **Dependabot alerts:** on
- **Dependabot security updates:** on
- **Secret scanning:** on
- **Push protection:** on

### 1.4 Actions secrets and variables (add as tasks need them)

Repository → **Settings → Secrets and variables → Actions**.

- **Secrets** (hidden after saving) go on the **Secrets** tab.
- **Variables** (not secret, visible) go on the **Variables** tab.

The full list, with which task first needs each, is in [section 8](#8-checklist). Each value is created in the parts below.

### 1.5 Rules for `main` (when the repository is public)

On the free plan, rules are enforced only on public repositories. Set this up as part of [7. Going public](#7-going-public).

Repository → **Settings → Rules → Rulesets → New ruleset → New branch ruleset**:

- **Name:** `main`
- **Enforcement status:** Active
- **Target branches:** Add target → Include default branch
- **Restrict deletions:** on
- **Block force pushes:** on
- **Require a pull request before merging:** on, with **Required approvals: 0** (GitHub doesn't let you approve your own pull requests; the "Manual test checklist" check enforces your review instead)
- **Require conversation resolution before merging:** on
- **Require status checks to pass:** on. Add every check that exists at that point. The full list once Foundation is done:
  - `lint`, `typecheck`, `unit`, `build`
  - `secrets`, `audit`, `privileged-key-usage`, `boundaries`
  - `db-and-integration`, `e2e`
  - `acceptance-coverage`, `branch-rules`
  - `Manual test checklist`
- **Bypass list:** leave empty

The `branch-rules` check (task T023) verifies these stay switched on.

---

## 2. Supabase (two projects)

First needed by T023. Free plan: 2 active projects, which is exactly what we use.

### 2.1 Account and organisation

1. Go to supabase.com → **Start your project** → sign in (signing in with GitHub is fine).
2. Create an **organisation** named `Homi` on the **Free** plan.

### 2.2 Create `homi-test`

1. **New project**:
    - **Name:** `homi-test`
    - **Region:** the closest to Israel (a Central EU region such as Frankfurt)
    - **Database password:** click **Generate a password**, save it in your password manager as "Homi — homi-test database password".
2. When it's ready, copy the **project reference**: the id in the project's URL (`supabase.com/dashboard/project/<project-ref>`), also shown under **Project Settings → General**.

### 2.3 Create `homi-prod`

Repeat 2.2 with the name `homi-prod` and its own generated password ("Homi — homi-prod database password").

### 2.4 Sign-in settings

In each project: **Authentication → Sign In / Providers**.

| Setting | `homi-test` | `homi-prod` |
| --- | --- | --- |
| Email provider | **On**; turn **Confirm email** off (test users are created already confirmed) | **Off** |
| Google provider | Optional (see [3](#3-google-sign-in)) | **On** (see [3](#3-google-sign-in)) |
| Allow new users to sign up | On | On |

**Authentication → URL Configuration:**

| Setting | `homi-test` | `homi-prod` |
| --- | --- | --- |
| Site URL | your Vercel preview domain pattern's base (filled in after [4](#4-vercel)) | your production URL (after [4](#4-vercel)) |
| Redirect URLs | `http://localhost:3000/**` and `https://homi-*-<your-vercel-scope>.vercel.app/**` | your production URL followed by `/**` only |

**Authentication → Rate Limits:** leave the defaults. Note down the sign-in limit shown there; task T031 records it in the repository so local development matches.

### 2.5 Values to copy

For each project, open **Project Settings → API Keys** and **Connect**:

| Value | Where it goes | Secret? |
| --- | --- | --- |
| Project URL (`https://<project-ref>.supabase.co`) | Vercel `NEXT_PUBLIC_SUPABASE_URL` | No |
| Publishable / anon key | Vercel `NEXT_PUBLIC_SUPABASE_ANON_KEY` | No (public by design) |
| Secret / service_role key | Password manager, then Vercel `SUPABASE_SERVICE_ROLE_KEY` | **Yes** |
| Connection string, **Transaction pooler** (port 6543), with your database password filled in | Password manager, then Vercel `DATABASE_URL` | **Yes** |
| Project reference | GitHub variable `SUPABASE_TEST_PROJECT_REF` or `SUPABASE_PROD_PROJECT_REF` | No |
| Database password | GitHub secret `SUPABASE_TEST_DB_PASSWORD` or `SUPABASE_PROD_DB_PASSWORD` | **Yes** |

Test values go to Vercel's **Preview** environment; production values to **Production** (see [4.3](#43-environment-variables)).

### 2.6 Access token for CI

Supabase → your avatar → **Account preferences → Access Tokens → Generate new token**, named `homi-ci`. Save it in your password manager, then add it as the GitHub secret `SUPABASE_ACCESS_TOKEN`.

---

## 3. Google sign-in

Needed for the production release (T039). Optional on test, where email sign-in is used. No billing or credit card is required.

### 3.1 Project

1. Go to console.cloud.google.com → project picker → **New project**, named `Homi`.
2. Open **Google Auth Platform** (formerly "OAuth consent screen").

### 3.2 Branding and audience

- **Branding:**
  - **App name:** Homi
  - **User support email:** your address
  - **Developer contact:** your address
  - **No logo.** Adding a logo can trigger a brand review.
- **Audience:**
  - **User type:** External
  - **Publishing status:** click **Publish app** so it shows **In production**.
  - Sign-in asks only for name, email and profile, so Google requires no verification. In "Testing" mode, sign-in would be limited to listed test users.

### 3.3 Client

**Clients → Create client:**

- **Application type:** Web application
- **Name:** `Homi web`
- **Authorized redirect URIs:**
  - `https://<homi-prod-ref>.supabase.co/auth/v1/callback`
  - `https://<homi-test-ref>.supabase.co/auth/v1/callback` (only if you want Google on test)

Copy the **Client ID** and **Client secret** into your password manager. Then in Supabase, for each project using Google, go to **Authentication → Sign In / Providers → Google**: paste both and save. They aren't stored anywhere else.

---

## 4. Vercel

First needed by T023. Do this after task T002 is merged, so there's an app to build.

### 4.1 Project

1. vercel.com → sign up or log in **with GitHub** (Hobby plan).
2. **Add New → Project → Import** `orionsa/homi`. Grant Vercel access to just this repository when GitHub asks.
3. **Framework preset:** Next.js. Leave the other settings at their defaults.
4. Before the first deploy succeeds, the app needs its environment variables (4.3). A failed first build is expected and harmless.

### 4.2 Protect previews

Project → **Settings → Deployment Protection**:

- **Vercel Authentication:** on
- **Scope:** **Standard Protection**. This protects previews and leaves the production domain public.

### 4.3 Environment variables

Project → **Settings → Environment Variables**. Add each name from the contract, choosing the right environment for each value:

| Name | Preview (test) | Production |
| --- | --- | --- |
| `HOMI_ENV` | `test` | `production` |
| `NEXT_PUBLIC_APP_URL` | leave unset (the app uses the preview's own address) | your production URL |
| `NEXT_PUBLIC_SUPABASE_URL` | `homi-test` URL | `homi-prod` URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `homi-test` publishable key | `homi-prod` publishable key |
| `DATABASE_URL` | `homi-test` transaction pooler | `homi-prod` transaction pooler |
| `SUPABASE_SERVICE_ROLE_KEY` | `homi-test` secret key | `homi-prod` secret key |
| `JOB_SECRET` | test job secret ([5](#5-generated-secrets)) | production job secret ([5](#5-generated-secrets)) |
| `TEST_USER_PASSWORD` | test-user password ([5](#5-generated-secrets)) | **never set** (the app refuses to start if it is) |

Never put a production value in the Preview environment.

### 4.4 Token for the preview check

Task T023 adds a check that previews really point at `homi-test`. It needs a Vercel token:

- Vercel → your avatar → **Account Settings → Tokens → Create**, named `homi-ci-read`, scoped to your Hobby account, with the shortest expiration you're comfortable renewing (for example 1 year).
- Vercel tokens can't be limited to read-only. The check script only reads, and the token lives only in GitHub secrets. If Vercel offers a read-only option when you create it, choose it.
- Save it in your password manager, then add it as the GitHub secret `VERCEL_READ_TOKEN`.

---

## 5. Generated secrets

First needed by T023. Generate each with your password manager's generator (at least 32 random characters), or in a terminal with `openssl rand -base64 32`, and save each in your password manager before using it.

| Secret | Where it goes |
| --- | --- |
| Test-user password | Vercel Preview `TEST_USER_PASSWORD` **and** GitHub secret `TEST_USER_PASSWORD` (same value). It's the password for all test logins on preview links. |
| Test job secret | Vercel Preview `JOB_SECRET`, and Supabase `homi-test` Vault (task T026 explains exactly where) |
| Production job secret (a different value) | Vercel Production `JOB_SECRET`, and Supabase `homi-prod` Vault (T026) |

Local development doesn't use these: `npm run setup:local` generates its own into `.env.local`.

---

## 6. Backups

First needed by T036. Backups are encrypted with a key only you hold and stored in your own Google Drive.

### 6.1 Encryption key pair

```bash
brew install age
```

```bash
age-keygen -o homi-backup.key
```

1. The command prints a **public key** starting with `age1...`. Add it as the GitHub **variable** (not secret) `BACKUP_AGE_PUBLIC_KEY`. It's safe to be public.
2. Open `homi-backup.key` and copy its **entire contents** into your password manager as a secure note: "Homi — backup private key". This is the only way to read backups. If it's lost, backups can't be restored.
3. Delete the file:

```bash
rm homi-backup.key
```

### 6.2 Google Drive access for the backup job

The backup job uploads to your Drive through a dedicated OAuth client that can only see files it created (`drive.file` scope).

1. In the Google Cloud project `Homi` (part 3): **APIs & Services → Library → Google Drive API → Enable**.
2. **Google Auth Platform → Data Access → Add or remove scopes:** add `.../auth/drive.file`. This scope doesn't require Google verification, and the app is already **In production** (3.2), so the access won't expire after 7 days.
3. **Clients → Create client:**
    - **Application type:** Desktop app
    - **Name:** `Homi backup`
    - Save the client ID and secret in your password manager.
4. Install rclone and connect it:

```bash
brew install rclone
```

```bash
rclone config
```

Answer: **n** (new remote), name `homi-drive`, storage **drive**, paste the `Homi backup` client ID and secret, scope **drive.file**, leave root folder and service account empty, **auto config: yes**. A browser opens: sign in with your Google account and allow.

5. Create the backup folder through rclone, so the job is allowed to see it:

```bash
rclone mkdir homi-drive:homi-backups
```

6. Show the remote's configuration and copy the whole `[homi-drive]` section:

```bash
rclone config show homi-drive
```

7. Add that section as the GitHub secret `BACKUP_RCLONE_CONFIG`. Keep the local rclone setup: the restore runbook uses it.

---

## 7. Going public

When you decide to make the repository public, in this order:

1. Confirm the latest CI run on `main` shows a clean `secrets` check, which scans the whole history.
2. Repository → **Settings → General → Danger Zone → Change visibility → Public**.
3. Turn on the security features ([1.3](#13-security-features-when-the-repository-is-public)).
4. Create the `main` ruleset ([1.5](#15-rules-for-main-when-the-repository-is-public)).
5. Confirm the `branch-rules` check passes on the next pull request.

---

## 8. Checklist

Tick as you go (in your own notes, not in this file).

| Item | Where it ends up | First needed by |
| --- | --- | --- |
| `SUPABASE_ACCESS_TOKEN` | GitHub secret | T024 |
| `SUPABASE_TEST_PROJECT_REF`, `SUPABASE_PROD_PROJECT_REF` | GitHub variables | T024 |
| `SUPABASE_TEST_DB_PASSWORD`, `SUPABASE_PROD_DB_PASSWORD` | GitHub secrets | T024 |
| `TEST_USER_PASSWORD` | GitHub secret + Vercel Preview | T023 |
| `VERCEL_READ_TOKEN` | GitHub secret | T023 |
| Vercel project with Standard Protection | Vercel | T023 |
| Vercel environment variables (4.3) | Vercel | T023 |
| Supabase sign-in and URL settings (2.4) | Supabase | T023 |
| Google sign-in client (3) | Supabase Google provider | T039 (optional earlier on test) |
| `BACKUP_AGE_PUBLIC_KEY` | GitHub variable | T036 |
| `BACKUP_RCLONE_CONFIG` | GitHub secret | T036 |
| Backup private key | Password manager only | T036 |
| Security features and `main` ruleset | GitHub | When going public |
