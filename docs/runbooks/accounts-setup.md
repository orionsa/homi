# Accounts and repository setup

One-time setup that only the product owner can do. It creates every account and setting the app needs, all on free plans. It's split into parts you can do separately; each part says which task first needs it, so nothing has to be done before it's useful.

The list of every setting and where it lives is the source of truth: [specs/001-foundation/contracts/environment.md](../../specs/001-foundation/contracts/environment.md). This guide tells you how to create each value and where to put it.

## Change log

- 2026-12-01: First version (task T001).
- 2026-12-29: Part 4.6: `heartbeat` runs every hour (every 6 on the test project), so the check runs it by hand (decision #110).
- 2026-12-02: Corrections from the first walkthrough: Supabase sign-in options, the new-project "Data access" choices, which API keys to use, the test project's Site URL, the redirect list's checkboxes, the hosted sign-in rate limit, using an existing Vercel account, and adding Vercel variables per environment.
- 2026-12-03: The preview and branch-rules checks (task T023): what they check, the two new required checks, and the Vercel token also as a Dependabot secret.
- 2026-12-03: Part 3 corrected: publishing the Google app needs a public homepage, a privacy policy page and an authorised domain, so it waits for those pages; until then the app stays in Testing with you as a test user. Google's consent screen names the Supabase address, not Homi.
- 2026-12-04: `migrate-test` added to the required checks (task T024).
- 2026-12-04: Part 1.6: email for failed workflow runs, so a failed production migration reaches you (task T025).
- 2026-12-04: Part 4.5: the fixed test address, which always shows the latest `main` with test data (decision #41).
- 2026-12-17: 4.3 has the push keys (spec 008, [push-keys.md](push-keys.md)).
- 2026-12-09: The homepage and privacy page exist (spec 004): 3.4 has their exact addresses and a contact-address step first; 4.3 has `HOMI_CONTACT_EMAIL`.
- 2026-12-04: Part 2.4: Supabase's rate limits don't protect one account, because they count Homi's server's address; Homi's own limit (5 wrong passwords per email in 15 minutes) does, test logins included (task T031, decision #44).
- 2026-12-04: Part 4.6: scheduled jobs: the app's address and job secret in each Supabase project's Vault, and Vercel's bypass secret so the test project's timer gets past the preview sign-in (task T026, decision #43).
- 2026-12-04: Part 4.5: the fixed test address needs a Vercel deploy hook (`VERCEL_TEST_DEPLOY_HOOK`): the first merge produced no `test` deployment without one (decision #42).
- 2026-12-06: Part 6.1: the public key is a long `age1pq1...` line with today's age (post-quantum), and the key is made outside the repository folder.
- 2026-12-06: Part 6: the backup's Drive access can be set up now, while the Google app is still in Testing; until it's published, reconnect it every 7 days (6.3). Part 1.6 also covers the nightly backup's failure emails (task T036, decision #49).
- 2026-12-13: Part 2.7: Realtime's "Allow public access to channels" is off on both projects, for shopping's live updates (spec 005, T003).
- 2026-12-25: New part 9: the "Homi Drive" client, the two Google APIs and the token key for the export to Google Sheets (spec 011, T005).
- 2026-12-26: Part 9 also covers Google Calendar sync: one more Google service and one more permission, with the same client and settings (spec 013, T004).
- 2026-12-31: Part 4.4: the Vercel token is no longer needed as a Dependabot secret; the preview checks are skipped for Dependabot's pull requests (decision #112).
- 2027-01-02: Part 9.1: "Google Picker API", for importing from Google Sheets, only if Google asks for it (spec 015, T002).
- 2027-01-02: The assistant's bot and AI key have their own runbook, [assistant.md](assistant.md) (spec 016).

## Ground rules

- **Never put a secret in the repository**, a pull request, an issue, a commit message or a chat. Secrets go only into: your password manager, Vercel's environment variables, GitHub's Actions secrets, or Supabase's own settings.
- **Keep every secret in your password manager first**, in one entry or folder named "Homi", then copy it to where it's used.
- **Screen and button names** are as of December 2026. If a label differs, use the closest match and mention it, so this guide can be updated.

## Overview: what's needed, and when

| Part | What you end up with | First needed by |
| --- | --- | --- |
| [1. GitHub](#1-github) | Repository settings, Actions secrets, later public with protections | 1.1 now; 1.3 when going public; 1.4 as each task asks; 1.6 before T025 merges |
| [2. Supabase](#2-supabase-two-projects) | Projects `homi-test` and `homi-prod` | T023 |
| [3. Google sign-in](#3-google-sign-in) | OAuth client for "Continue with Google"; the app published | Client: any time. Publishing: once the homepage and privacy page are live, before real data (until then the backup's Drive access lasts 7 days) |
| [4. Vercel](#4-vercel) | The app hosted, with protected previews | T023 |
| [5. Generated secrets](#5-generated-secrets) | Test-user password, job secrets | T023 |
| [6. Backups](#6-backups) | Encryption keys and the Drive folder | T036 |
| [7. Going public](#7-going-public) | The final checklist before changing visibility | When you decide |
| [9. Google Sheets export](#9-google-sheets-export) | Homi may create spreadsheets in a person's own Drive, once they agree | Preview: before testing spec 011's T007. Production: before the export is released |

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
  - `preview-environment`, `preview-protection`, `migrate-test`
  - `Manual test checklist`
- **Bypass list:** leave empty

The `branch-rules` check (task T023) verifies that pull requests, required checks (including `Manual test checklist`) and the force-push block stay switched on. While the repository is private it passes with a note, because GitHub's free plan neither enforces nor shows rules there.

### 1.6 Email when a workflow run fails (needed by T025)

After a merge, the `Migrate production` workflow applies database changes to `homi-prod`. GitHub tells the person whose merge started a run when it fails, which is you, so turn on email for it:

GitHub → your avatar → **Settings → Notifications → System → Actions**:

- **Notify me:** tick **Email** (and **On GitHub** if you like)
- **Only notify for failed workflows:** on

Merges made by Claude with your GitHub login count as yours too.

The nightly `Backup` workflow (task T036) runs on a timer, not after a merge. GitHub sends its failure emails to whoever last changed its schedule line in `.github/workflows/backup.yml`: you, when you merge the pull request that adds it. The same setting covers it.

---

## 2. Supabase (two projects)

First needed by T023. Free plan: 2 active projects, which is exactly what we use.

### 2.1 Account and organisation

1. Go to supabase.com → **Start your project** → sign in. GitHub, or email and password, both work; nothing in the setup depends on which. Supabase doesn't offer Google sign-in for its own dashboard. With email and password, generate the password in your password manager.
2. Turn on two-factor authentication: your avatar → **Account preferences → Security**. This login controls both databases.
3. Create an **organisation** named `Homi` on the **Free** plan.

### 2.2 Create `homi-test`

1. **New project**:
    - **Name:** `homi-test`
    - **Region:** the closest to Israel (a Central EU region such as Frankfurt)
    - **Database password:** click **Generate a password**, save it in your password manager as "Homi — homi-test database password" before creating the project (it isn't shown again).
    - **Data access** (under security options): keep the defaults.
        - **Enable Data API:** on. The app doesn't read data through it (decision #21), and the household schemas are never exposed to it (decision #34).
        - **Grant API access to new tables automatically:** off.
        - **Enable RLS on new tables automatically:** off. The migrations turn on row-level security for every table themselves.
    - Any other options: leave at their defaults.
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
| Site URL | `http://localhost:3000` | your production URL, without a trailing slash (after [4](#4-vercel)) |
| Redirect URLs | `http://localhost:3000/**` and `https://homi-*-<your-vercel-scope>.vercel.app/**` (after [4](#4-vercel)) | your production URL followed by `/**` only |

- **Site URL** must be one exact address. Previews get a new address each time, so the test project uses localhost; the app always sends its own address when signing in, so previews still work.
- **Your Vercel scope** is the part between the slashes in the project's dashboard address, `vercel.com/<your-vercel-scope>/homi`. The pattern covers both per-deployment (`homi-<hash>-<scope>.vercel.app`) and per-branch (`homi-git-<branch>-<scope>.vercel.app`) previews.
- **Accepted risk:** someone else could in theory name a Vercel project so its address matches the test pattern. This is accepted because it applies only to `homi-test` (no real data), password sign-in there doesn't use the redirect, and Supabase's sign-in links only complete in the browser that started them. Production allows its exact address only.
- **The checkbox next to each redirect URL** only selects entries for removal. Unticked entries are active.

**Authentication → Rate Limits:** leave the defaults. When checked on 2026-12-02 they matched local `supabase/config.toml`: sign-ups and sign-ins 30 per 5 minutes per IP, token refreshes 150 per 5 minutes, token verifications 30 per 5 minutes, emails 2 per hour. Keep the same defaults in both projects. They aren't what protects sign-in: Supabase counts the address of the caller, and the caller is Homi's server, not the person. Homi has its own limit instead (task T031, decision #44): after 5 wrong passwords for one email within 15 minutes, that email can't sign in for a while, even with the right password, and the sign-in screen (in Hebrew before signing in) says "יותר מדי ניסיונות" ("too many attempts"). It applies to the test logins too: if you lock one out by mistyping, wait 15 minutes or use another login.

### 2.5 Values to copy

For each project, open **Project Settings → API Keys** and **Connect**:

| Value | Where it goes | Secret? |
| --- | --- | --- |
| Project URL (`https://<project-ref>.supabase.co`) | Vercel `NEXT_PUBLIC_SUPABASE_URL` | No |
| Publishable key (starts `sb_publishable_`) | Vercel `NEXT_PUBLIC_SUPABASE_ANON_KEY` | No (public by design) |
| Secret key (starts `sb_secret_`) | Password manager, then Vercel `SUPABASE_SERVICE_ROLE_KEY` | **Yes** |
| Connection string: **Connect → Transaction pooler** (port 6543), with `[YOUR-PASSWORD]` replaced by the database password | Password manager, then Vercel `DATABASE_URL` | **Yes** |
| Project reference | GitHub variable `SUPABASE_TEST_PROJECT_REF` or `SUPABASE_PROD_PROJECT_REF` | No |
| Database password | GitHub secret `SUPABASE_TEST_DB_PASSWORD` or `SUPABASE_PROD_DB_PASSWORD` | **Yes** |

Use the new publishable and secret keys. If the page also shows a "Legacy" tab with `anon` and `service_role` keys, ignore it: the app accepts either kind, and Supabase is moving away from the legacy ones. The variable names still say `ANON_KEY` and `SERVICE_ROLE_KEY` because local development uses the legacy-style keys `supabase status` prints.

Test values go to Vercel's **Preview** environment; production values to **Production** (see [4.3](#43-environment-variables)).

### 2.6 Access token for CI

Supabase → your avatar → **Account preferences → Access Tokens → Generate new token**, named `homi-ci`. Save it in your password manager, then add it as the GitHub secret `SUPABASE_ACCESS_TOKEN`.

### 2.7 Realtime: private channels only

First needed by spec 005, T003 (live updates on shopping lists). In each project (`homi-test` and `homi-prod`): **Realtime → Settings** (in some versions of the dashboard: **Project Settings → Realtime**).

- **Allow public access to channels:** **off** (the switch is grey), then **Save**. With it off, only private channels exist: a phone joins a house's channel only when it's signed in and the database says it's a member of that house.
- A yellow note **"No Realtime RLS policies found"** may appear. Don't click **Create policy**: migration 0016 adds the rule. The note goes away once that migration has reached the project (`homi-test` when the task's pull request runs, `homi-prod` when the shopping phase reaches `main`).

---

## 3. Google sign-in

Needed for the production release (T039). Optional on test, where email sign-in is used. No billing or credit card is required.

Publishing the app (3.4) needs the app's public homepage and privacy page to be live ([privacy.md](../product/privacy.md#public-pages)). Until then the app stays in **Testing**: only listed test users can sign in with Google, and the backup job's Drive access (6.2) expires every 7 days, so you reconnect it weekly (6.3). Publish before any real house exists.

### 3.1 Project

1. Go to console.cloud.google.com → project picker → **New project**, named `Homi`.
2. Open **Google Auth Platform** (formerly "OAuth consent screen").

### 3.2 Branding and audience

- **Branding:**
  - **App name:** Homi
  - **User support email:** your address
  - **Developer contact:** your address
  - **No logo.** Adding a logo can trigger a brand review.
  - Leave the homepage, privacy policy and authorised domain empty for now; 3.4 fills them in.
- **Audience:**
  - **User type:** External
  - **Publishing status:** leave it in **Testing** for now (**Publish app** stays greyed out until 3.4).
  - **Test users:** add your own Google account, so you can try Google sign-in before publishing.

Google's consent screen will say "continue to `<ref>.supabase.co`" rather than "Homi". Changing that needs a Supabase custom domain, which is a paid feature, so it stays as is.

### 3.3 Client

**Clients → Create client:**

- **Application type:** Web application
- **Name:** `Homi web`
- **Authorized redirect URIs:**
  - `https://<homi-prod-ref>.supabase.co/auth/v1/callback`
  - `https://<homi-test-ref>.supabase.co/auth/v1/callback` (only if you want Google on test)

Copy the **Client ID** and **Client secret** into your password manager. Then in Supabase, for each project using Google, go to **Authentication → Sign In / Providers → Google**: paste both and save. They aren't stored anywhere else.

### 3.4 Publish the app (once the homepage and privacy page are live)

The pages exist since spec 004: the homepage at the production address itself, and the privacy page at `/privacy`.

0. **Contact address first.** The privacy page shows an email address for privacy requests (see the [account-erasure runbook](account-erasure.md)). Create a dedicated one for Homi, save it in your password manager's "Homi" entry, then in Vercel add `HOMI_CONTACT_EMAIL` for **Production** (and Preview if you like) and redeploy (4.3). Open `/privacy` signed out and check the address shows under "יצירת קשר".
1. **Branding:**
    - **App homepage:** the production address, for example `https://homi-mu-green.vercel.app`
    - **Privacy policy:** the privacy page on the same address, for example `https://homi-mu-green.vercel.app/privacy`
    - **Authorised domains:** add the production host, for example `homi-mu-green.vercel.app`. `vercel.app` is a public suffix, so this subdomain counts as your own domain.
    - If Google asks you to prove you own the domain, it does that through Google Search Console, with a verification tag or file on the homepage. Ask for it to be added to the app.
2. **Audience → Publish app**, then check it shows **In production**. Sign-in asks only for name, email and profile (and the backup client for `drive.file`), all non-sensitive, so Google requires no verification review.
3. If the production address ever changes (for example to a custom domain), update these three settings.

---

## 4. Vercel

First needed by T023. Do this after task T002 is merged, so there's an app to build.

### 4.1 Project

1. vercel.com → sign up or log in **with GitHub** (Hobby plan). An existing Hobby account you use for other projects is fine; if it doesn't log in with GitHub, connect GitHub under **Account Settings → Authentication** first. See [4.4](#44-token-for-the-preview-check) for what sharing an account means for the CI token.
2. **Add New… → Project**, then **Import** next to `homi`. If `homi` isn't listed, click **Adjust GitHub App Permissions**, keep **Only select repositories**, add `homi` and save.
3. On **Configure Project**:
    - **Project Name:** `homi`
    - **Framework preset:** Next.js. Leave the root directory and build settings at their defaults.
    - **Environment Variables:** leave empty. Anything added here goes to every environment, and test and production values must stay apart (4.3).
4. **Deploy.** The app needs its environment variables (4.3) before a build can succeed, so this first build fails. That's expected and harmless.

### 4.2 Protect previews

Project → **Settings → Deployment Protection**:

- **Vercel Authentication:** on
- **Scope:** **Standard Protection**. This protects previews and leaves the production domain public.

### 4.3 Environment variables

Project → **Settings → Environment Variables** (on the Homi project, never as a shared or account-wide variable). Add each name twice: once with only **Preview** ticked, once with only **Production** ticked. Leave **Development** unticked; local development uses `.env.local`.

- Turn on **Sensitive** for the secret values (`DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `JOB_SECRET`, `TEST_USER_PASSWORD`, `VAPID_PRIVATE_KEY`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_TOKEN_KEY`). Leave the others readable: the preview check (T023) reads `NEXT_PUBLIC_SUPABASE_URL`.
- The production URL is under **Settings → Domains**. Enter it without a trailing slash.
- After adding or changing variables, **Deployments → ⋯ → Redeploy**. `NEXT_PUBLIC_` values are built into the app, so they only take effect in a new build.

| Name | Preview (test) | Production |
| --- | --- | --- |
| `HOMI_ENV` | `test` | `production` |
| `NEXT_PUBLIC_APP_URL` | leave unset (the app uses the branch's address, so links made on the fixed test address point to it) | your production URL |
| `NEXT_PUBLIC_SUPABASE_URL` | `homi-test` URL | `homi-prod` URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `homi-test` publishable key | `homi-prod` publishable key |
| `DATABASE_URL` | `homi-test` transaction pooler | `homi-prod` transaction pooler |
| `SUPABASE_SERVICE_ROLE_KEY` | `homi-test` secret key | `homi-prod` secret key |
| `JOB_SECRET` | test job secret ([5](#5-generated-secrets)) | production job secret ([5](#5-generated-secrets)) |
| `TEST_USER_PASSWORD` | test-user password ([5](#5-generated-secrets)) | **never set** (the app refuses to start if it is) |
| `HOMI_CONTACT_EMAIL` | optional: the same contact address | the Homi contact address (3.4); not secret, but personal data, so never in the repository |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | the Preview push pair, and the fixed test address ([push-keys.md](push-keys.md)) | the Production push pair, and your production URL |
| `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_TOKEN_KEY` | optional: all three or none ([9](#9-google-sheets-export)) | the same client, and **a different** token key ([9](#9-google-sheets-export)) |

Never put a production value in the Preview environment.

The `preview-environment` check (task T023) runs on every pull request except Dependabot's (4.4) and fails, naming what to fix, if:

- a Preview setting above is missing, or `NEXT_PUBLIC_APP_URL` is set for Preview;
- Preview's `HOMI_ENV` isn't `test`, or its `NEXT_PUBLIC_SUPABASE_URL` isn't the `homi-test` URL;
- a variable is shared by Preview and Production, or has a value for one branch only;
- a secret isn't marked **Sensitive**, or `TEST_USER_PASSWORD` is set for Production.

It reads only the variables' names, plus the values of Preview's `HOMI_ENV` and `NEXT_PUBLIC_SUPABASE_URL`. The `preview-protection` check waits for the pull request's preview and opens it without signing in: it must be sent to Vercel's sign-in (4.2).

### 4.4 Token for the preview check

Task T023 adds a check that previews really point at `homi-test`. It needs a Vercel token:

- Vercel → your avatar → **Account Settings → Tokens** (vercel.com/account/settings/tokens) → **Create Token**, named `homi-ci-read`, scoped to your Hobby account, with the shortest expiration you're comfortable renewing (for example 1 year). Set a reminder to renew it.
- Copy it straight away: Vercel shows it only once. If it's lost, delete it and create a new one.
- Vercel tokens can't be limited to read-only. The check script only reads, and the token lives only in GitHub secrets. If Vercel offers a read-only option when you create it, choose it.
- On a Hobby account the token reaches every project in the account, not just Homi, because separate teams need a paid plan. If the account also holds other projects, a leaked token would expose them too. Keep the expiry short, or use a separate Vercel account for Homi if that's not acceptable.
- Save it in your password manager, then add it as the GitHub secret `VERCEL_READ_TOKEN`.
- Dependabot's pull requests can't read this secret, so both preview checks are skipped for them (decision #112). No Dependabot secret is needed.
- When you renew the token, update the secret.

### 4.5 Fixed test address

Next to each pull request's own preview link, the test environment has one address that doesn't change and always shows the latest `main`: merged features that aren't released yet, with test data. It uses the same `homi-test` database and test logins as the previews, so your real house on production is never involved.

```text
https://homi-git-test-<your-vercel-scope>.vercel.app
```

How it works: after each merge, the **Sync test branch** workflow moves the `test` branch to the merged commit, then asks Vercel to build it through a deploy hook. Vercel builds it as a preview with the Preview settings (4.3), and gives each branch an address that always points at its newest deployment. The deploy hook is needed because `test` always points at a commit Vercel has just built for production: on the first merge, the push alone produced no `test` deployment (decision #42). Release switches are read from the `homi-test` database, where they're on, so unreleased features show here and not in production.

- **Nobody commits to `test` by hand.** The next merge overwrites it. Changes go through pull requests to `main` as usual.
- **Don't give `test` its own environment variables** (Vercel lets you set a value for one branch only). It must use the same Preview settings as every preview, and the `preview-environment` check fails on a value set for one branch only.
- Each merge now makes two deployments (production and `test`), well within the Hobby plan's limits.

**Set up once: the deploy hook.**

1. Vercel → Homi → **Settings → Git → Deploy Hooks**: name `test branch`, branch `test`, **Create Hook**.
2. Copy the address it shows into your password manager as "Homi — Vercel test deploy hook". It's a secret: anyone holding it can start builds.
3. GitHub → repository → **Settings → Secrets and variables → Actions → New repository secret**: name `VERCEL_TEST_DEPLOY_HOOK`, value the address.
4. Repository → **Actions → Sync test branch → Run workflow** (on `main`). It goes green; a few minutes later Vercel has a `test` deployment.

Until the secret is set, every merge's **Sync test branch** run fails with a note pointing here, and GitHub emails you (1.6). If the hook is ever deleted or replaced, update the secret the same way.

**Then check it once:**

1. Repository → **Code → branches**: `test` exists and its latest commit is the same as `main`'s.
2. Vercel → Homi → **Deployments**: there's a Preview deployment for the branch `test`. Open it: its details list the branch address among its domains. Check it has the form above and bookmark it. (Vercel shortens addresses longer than 63 characters before `.vercel.app`; if yours is shortened, the redirect check in step 5 matters more.)
3. Open the address in a private window: Vercel asks you to sign in. Standard Protection (4.2) covers every address except production's.
4. Sign in to Vercel, then to Homi with a test login (README, "Test houses and logins"; the password is in your password manager): you see the same test houses as on a pull request's preview.
5. Supabase `homi-test` → **Authentication → URL Configuration**: the redirect pattern `https://homi-*-<your-vercel-scope>.vercel.app/**` (2.4) already covers this address, so there's nothing to add. (Password sign-in doesn't use it; Google sign-in on the test project does.)

If the address shows an older version: Repository → **Actions → Sync test branch** → the latest run. If it failed, fix the cause and re-run it. If it passed but Vercel made no new deployment, check the deploy hook still exists in Vercel and matches the `VERCEL_TEST_DEPLOY_HOOK` secret, then run the workflow by hand (set-up step 4).

Optional, a nicer name: Vercel → Homi → **Settings → Domains → Add Domain**, enter a free name such as `<something>.vercel.app` (if it's taken, try another), choose **Preview** and set **Git Branch** to `test`. Standard Protection covers it too; check that in a private window. It doesn't match the redirect pattern, so add `https://<something>.vercel.app/**` to `homi-test`'s redirect URLs (2.4).

### 4.6 Scheduled jobs

Needed once task T026 is merged. Every hour (on the test project every 6 hours), each Supabase project calls the app's `heartbeat` job (`POST /api/jobs/heartbeat`). The schedule arrives with the migrations; it sends nothing until the project knows the app's address and the job secret, which you store in its **Vault** (Supabase's encrypted store for secrets). Later specs add more jobs that use the same settings.

Every test address is behind Vercel's sign-in (4.2), so the test project's call also carries Vercel's **Protection Bypass for Automation** secret, which lets that one caller through. It's free on every plan.

**1. Vercel bypass secret (test only).** Vercel → Homi → **Settings → Deployment Protection → Protection Bypass for Automation** → **Add Secret** (leave the value empty to let Vercel generate it) → **Save**. Copy the value into your password manager as "Homi — Vercel automation bypass". Anyone holding it can open your test addresses without signing in to Vercel, so treat it like a password.

**2. Vault, in each project.** Supabase → the project → **Integrations → Vault** (or search for "Vault") → **Add new secret**. Use exactly these names; descriptions are optional.

| Name | `homi-test` | `homi-prod` |
| --- | --- | --- |
| `homi_app_url` | the fixed test address (4.5), without a trailing slash | your production address, without a trailing slash |
| `homi_job_secret` | the test job secret (5), the same value as Vercel Preview `JOB_SECRET` | the production job secret (5), the same value as Vercel Production `JOB_SECRET` |
| `homi_vercel_bypass` | the bypass secret from step 1 | **don't add**: production isn't behind Vercel's sign-in |

Add them in the dashboard, not by typing SQL, so the values don't end up in the SQL editor's history.

**3. Check it.** Supabase → the project → **SQL Editor**, run `select platform.call_job('heartbeat');`, and wait a minute. Then **Table Editor** → schema `platform` → table `job_runs` has a `heartbeat` row whose `last_finished_at` is recent and `last_status` is `ok`.

If it doesn't appear, open **SQL Editor** and run:

```sql
select created, status_code, error_msg from net._http_response order by created desc limit 5;
```

- no rows: the Vault names are misspelled, or the schedule hasn't run yet
- `401` with a short JSON answer: `homi_job_secret` doesn't match that environment's Vercel `JOB_SECRET`
- `401` or a Vercel sign-in page (test): `homi_vercel_bypass` is missing or doesn't match Vercel's
- `404`: `homi_app_url` is wrong, or the fixed test address isn't built yet (4.5)
- `500`: the job ran and failed; Vercel → the deployment → **Logs** shows why

**When something changes:** a new production address or a new job secret means updating the Vault value in the same project (Vault → the secret → **Edit**). If you regenerate the bypass secret in Vercel, update `homi_vercel_bypass` in `homi-test`.

---

## 5. Generated secrets

First needed by T023. Generate each with your password manager's generator (at least 32 random characters), or in a terminal with `openssl rand -base64 32`, and save each in your password manager before using it.

| Secret | Where it goes |
| --- | --- |
| Test-user password | Vercel Preview `TEST_USER_PASSWORD` **and** GitHub secret `TEST_USER_PASSWORD` (same value). It's the password for all test logins on preview links. |
| Test job secret | Vercel Preview `JOB_SECRET`, and Supabase `homi-test` Vault as `homi_job_secret` ([4.6](#46-scheduled-jobs)) |
| Production job secret (a different value) | Vercel Production `JOB_SECRET`, and Supabase `homi-prod` Vault as `homi_job_secret` ([4.6](#46-scheduled-jobs)) |

Local development doesn't use these: `npm run setup:local` generates its own into `.env.local`.

---

## 6. Backups

First needed by T036. Backups are encrypted with a key only you hold and stored in your own Google Drive.

### 6.1 Encryption key pair

```bash
brew install age
```

Make the key in your home folder, not inside the repository folder, so the key file can't end up in a commit:

```bash
cd ~ && age-keygen -o homi-backup.key
```

1. The command prints a **public key** starting with `age1pq1...`, a single long line of about 1,950 characters (a post-quantum key, the default since age 1.4; an older age prints a short `age1...` key, which also works). Add it as the GitHub **variable** (not secret) `BACKUP_AGE_PUBLIC_KEY`. It's safe to be public.
2. Open `homi-backup.key` and copy its **entire contents** into your password manager as a secure note: "Homi — backup private key". This is the only way to read backups. If it's lost, backups can't be restored.
3. Delete the file:

```bash
rm ~/homi-backup.key
```

### 6.2 Google Drive access for the backup job

The backup job uploads to your Drive through a dedicated OAuth client that can only see files it created (`drive.file` scope).

1. In the Google Cloud project `Homi` (part 3): **APIs & Services → Library → Google Drive API → Enable**.
2. **Google Auth Platform → Data Access → Add or remove scopes:** add `.../auth/drive.file`. This scope doesn't require Google verification. While the app is in **Testing**, the access this sets up expires after 7 days, so reconnect it weekly (6.3) until you publish (3.4); after that it doesn't expire.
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

Answer: **n** (new remote), name `homi-drive`, storage **drive**, paste the `Homi backup` client ID and secret, scope **drive.file**, leave root folder and service account empty, **auto config: yes**. A browser opens: sign in with your Google account and allow. While the app is in Testing, Google first warns that it hasn't verified the app: it's your own, so choose **Continue**.

5. Create the backup folder through rclone, so the job is allowed to see it:

```bash
rclone mkdir homi-drive:homi-backups
```

6. Show the remote's configuration and copy the whole `[homi-drive]` section:

```bash
rclone config show homi-drive
```

7. Add that section as the GitHub secret `BACKUP_RCLONE_CONFIG`. Keep the local rclone setup: the restore runbook uses it.

### 6.3 Reconnect Drive every 7 days (only while the Google app is in Testing)

Google ends a Testing app's Drive access after 7 days. The next nightly backup then fails and GitHub emails you. Before that, or once the email arrives:

```bash
rclone config reconnect homi-drive:
```

A browser opens: sign in and allow, as before. Then show the section again (step 6 above) and replace the GitHub secret `BACKUP_RCLONE_CONFIG` with it. To check, run **Actions → Backup → Run workflow**. Once the app is **In production** (3.4), reconnect one last time; after that it isn't needed.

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
| Email for failed workflow runs (1.6) | Your GitHub notification settings | T025 |
| `SUPABASE_TEST_PROJECT_REF`, `SUPABASE_PROD_PROJECT_REF` | GitHub variables | T024 |
| `SUPABASE_TEST_DB_PASSWORD`, `SUPABASE_PROD_DB_PASSWORD` | GitHub secrets | T024 |
| `TEST_USER_PASSWORD` | GitHub secret + Vercel Preview | T023 |
| `VERCEL_READ_TOKEN` | GitHub secret | T023 |
| `VERCEL_TEST_DEPLOY_HOOK` (4.5) | GitHub secret | Fixed test address |
| Vercel automation bypass secret (4.6) | Password manager, then `homi-test` Vault `homi_vercel_bypass` | T026 |
| Vault `homi_app_url`, `homi_job_secret` (4.6) | `homi-test` and `homi-prod` Vault | T026 |
| Vercel project with Standard Protection | Vercel | T023 |
| Vercel environment variables (4.3) | Vercel | T023 |
| Fixed test address checked and bookmarked (4.5) | Your browser | After the pull request that adds it merges |
| Supabase sign-in and URL settings (2.4) | Supabase | T023 |
| Google sign-in client (3) | Supabase Google provider | T039 (optional earlier on test) |
| Google app published (3.4) | Google Auth Platform | Before real data (needs the homepage and privacy page); until then, reconnect Drive weekly (6.3) |
| `BACKUP_AGE_PUBLIC_KEY` | GitHub variable | T036 |
| `BACKUP_RCLONE_CONFIG` | GitHub secret | T036 |
| Backup private key | Password manager only | T036 |
| Realtime public access off (2.7) | `homi-test` and `homi-prod` | Spec 005, T003 |
| Security features and `main` ruleset | GitHub | When going public |
| "Homi Drive" client and `GOOGLE_TOKEN_KEY` (9) | Vercel Preview, later Production | Spec 011, before testing T007 |
| The assistant's bot and AI key ([assistant.md](assistant.md)) | Vercel Preview, later Production | Spec 016, before testing it |

---

## 9. Google Sheets export

Lets an adult connect their own Google Drive, so Homi can make a spreadsheet of the house's money there (spec 011). About 15 minutes, free, no billing or credit card, and no Google review. Until it's done, everything else in Homi works and the export screen says it isn't set up.

**Never commit any of these values**, and never paste them in a pull request or a chat. They go only in your password manager and in Vercel.

**Google Calendar sync uses the same setup** (spec 013), with one more service and one more permission: steps 9.1 and 9.2 include them. It needs no other client, setting or key.

### 9.1 Turn on the three Google services

1. Go to console.cloud.google.com and check the project picker at the top says **Homi**.
2. Menu → **APIs & Services → Library**.
3. Search for **Google Sheets API**, open it and click **Enable**.
4. Go back to the Library, search for **Google Drive API** and open it. If it says **Manage**, it's already on (the backup uses it); otherwise click **Enable**.
5. The same for **Google Calendar API** (for Calendar sync; done 2026-12-26).

**For importing from Google Sheets** (spec 015), only if Google's page says an API isn't enabled when you choose a spreadsheet: search the Library for **Google Picker API**, open it and click **Enable**. It's free. Wait a few minutes and try again. Nothing else changes: the import uses the same client, settings and permission as the export.

### 9.2 Check the permissions

1. Menu → **Google Auth Platform → Data access → Add or remove scopes**.
2. Tick these four. Use the filter box to find each:
    - `openid`
    - `.../auth/userinfo.email`
    - `.../auth/drive.file` (already ticked, for the backup)
    - `.../auth/calendar.app.created` (for Calendar sync: only calendars Homi makes; done 2026-12-26)
3. **Update**, then **Save**. All four are under "non-sensitive scopes", so Google asks for no review. If one shows under "sensitive" or "restricted", stop: it's the wrong one.

### 9.3 Create the "Homi Drive" client

1. **Google Auth Platform → Clients → Create client**.
2. **Application type:** Web application. **Name:** `Homi Drive`.
3. Leave **Authorized JavaScript origins** empty.
4. Under **Authorized redirect URIs**, click **Add URI** three times and enter, with your own addresses:
    - `https://<your production address>/google/callback`
    - `https://homi-git-test-<your-vercel-scope>.vercel.app/google/callback` (the fixed test address, [4.5](#45-fixed-test-address))
    - `http://localhost:3000/google/callback`
5. **Create**. Copy the **Client ID** and the **Client secret** to your password manager's "Homi" folder now: Google may not show the secret again.

Don't change the other two clients, "Homi web" (sign-in) and "Homi backup".

### 9.4 Make the token keys

The key encrypts each person's access to their Drive or calendar before Homi stores it. Make one for Preview and **a different one** for Production: run this twice in a terminal, and save each result in your password manager with its name.

```bash
openssl rand -base64 32
```

Each is 44 characters and ends with `=`. Copy all of it.

### 9.5 Add them to Vercel

Homi project → **Settings → Environment Variables**, as in [4.3](#43-environment-variables): each name separately for **Preview** and for **Production**.

| Name | Preview | Production | Sensitive |
| --- | --- | --- | --- |
| `GOOGLE_DRIVE_CLIENT_ID` | the Client ID | the same Client ID | off |
| `GOOGLE_DRIVE_CLIENT_SECRET` | the Client secret | the same Client secret | **on** |
| `GOOGLE_TOKEN_KEY` | the Preview key | the Production key | **on** |

- **Add all three of an environment in one go**, before anything is deployed or merged: with only some of them, the app refuses to start and names what's missing.
- Production's three can wait until just before the export is released.
- Never add `GOOGLE_ACCOUNTS_URL` or `GOOGLE_API_URL` to Vercel: they point at a fake Google, and the app refuses to start with them there.
- Check that Preview's `VAPID_SUBJECT` is the fixed test address, as in [push-keys.md](push-keys.md): previews use it to find where Google sends people back.
- Then **Deployments → ⋯ → Redeploy** the preview you want to test, and the latest deployment of the `test` branch. After adding Production's three, redeploy production too: without that, the export stays "page not found" there even once it's switched on.

### 9.6 Testing it with your own account

Connect **a Google account other than the one that holds the backups**. One of the tests removes Homi's access in the Google account, and Google then removes it for everything in the Homi project, the nightly backup included.

If the backup does stop, reconnect it with [6.2](#62-google-drive-access-for-the-backup-job).

### 9.7 Trying real Google on your own computer (optional)

`npm run setup:local` points local runs at a fake Google (`npm run fake:google`), which is enough for everything except Google's own screens. To try the real one, in `.env.local`: put the Client ID and secret in the first two settings, keep the `GOOGLE_TOKEN_KEY` already there, and delete the lines `GOOGLE_ACCOUNTS_URL` and `GOOGLE_API_URL`. Restart `npm run dev`. To go back, delete all the `GOOGLE_` lines and run `npm run setup:local` again.

### 9.8 Changing the token key

Only if you think a key leaked. Make a new one (9.4), replace `GOOGLE_TOKEN_KEY` in that environment and redeploy. Homi can't open what the old key encrypted, so **everyone in that environment has to connect Google Drive and Google Calendar again**, and nightly copies and Calendar sync wait until they do. The spreadsheets already in people's Drives aren't affected. See also [leaked-secret.md](leaked-secret.md).

If the **client secret** leaked: **Clients → Homi Drive → Add secret**, put the new one in Vercel for both environments, redeploy, then disable and delete the old one. Nobody has to connect again.
