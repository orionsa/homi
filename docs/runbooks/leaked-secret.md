# A secret leaked: what to do

Use this when a password, key, token or connection string has ended up somewhere it shouldn't: a commit, a pull request, an issue, a CI log, a screenshot or a chat. It applies even if the repository is private at the time, and even if you're not sure the value was real.

## Change log

- 2027-01-02: The assistant's keys (spec 016).
- 2026-12-25: The export's Google client secret and token key (spec 011).
- 2026-12-17: The push private key (spec 008).
- 2026-12-01: First version (task T004).

## The one rule

**Replace the secret at its provider the same day.** Deleting the commit, rewriting history or making the repository private is not enough: anything public for even a minute may already be copied by bots that watch GitHub, and forks, caches and pull request pages keep old commits. Once the old value no longer works, the leak is harmless; until then, assume someone has it.

## Steps

1. **Stop the spread.** Don't paste the value anywhere else while dealing with it, including chats with Claude. Refer to it by its setting name (for example `SUPABASE_SERVICE_ROLE_KEY`).
2. **Replace it at the provider**, using the table below. Create the new value, then switch off the old one.
3. **Put the new value where it's used:** your password manager first, then Vercel environment variables, GitHub Actions secrets or Supabase settings, as listed for that setting in [contracts/environment.md](../../specs/001-foundation/contracts/environment.md). Update your own `.env.local` if it uses it.
4. **Redeploy** production and any open previews in Vercel, so they pick up the new value.
5. **Check it worked:** the app works, and the old value is refused (for example, a request with the old key fails).
6. **Look for misuse** during the time the value was exposed: Supabase → project → Logs (API and database); Google Cloud → Security; GitHub → Settings → Security log; Vercel → project → Logs.
7. **Clean up the repository** (optional once step 2 is done). Remove the value in a normal pull request. Rewriting history is usually not worth it: the value is now useless. If you decide to, ask before doing it, because it changes every later commit.
8. **Write it down**: one line in this document's change log or the pull request saying what leaked, when, and that it was replaced. Never include the value.

## Where to replace each secret

| Setting | Where to replace it |
| --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → project → Project Settings → API Keys: create a new secret key, then delete the old one. |
| `DATABASE_URL` (the password in it) | Supabase → project → Project Settings → Database → Reset database password. Every connection string with the old password stops working. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public by design (it's sent to every browser), so a leak isn't an emergency. Rotate it only if Supabase asks. |
| `JOB_SECRET`, `TEST_USER_PASSWORD` | Generate a new value as in [accounts-setup.md, part 5](accounts-setup.md#5-generated-secrets). For the test password, also reset the test users (`npm run seed` on the test project, once T016 exists). |
| `VAPID_PRIVATE_KEY` (push) | Make a new pair for that environment and replace both keys: [push-keys.md](push-keys.md#if-a-private-key-leaks). Devices there turn notifications on again. |
| Google OAuth client secret | Google Cloud → APIs & Services → Credentials → the client → Reset secret. Then update it in Supabase → Authentication → Sign In / Providers → Google. |
| `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_TOKEN_KEY` (export to Google Sheets) | [accounts-setup.md, 9.8](accounts-setup.md#98-changing-the-token-key). A new token key means everyone in that environment connects Google Drive again. |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `AI_API_KEY` (the assistant) | [assistant.md](assistant.md#if-a-key-leaks). Nobody has to connect their Telegram again. |
| Supabase access token (CI) | Supabase → Account → Access Tokens: revoke it, create a new one, update the GitHub Actions secret. |
| Vercel token | Vercel → Account Settings → Tokens: delete it, create a new one, update the GitHub Actions secret. |
| Backup Google Drive credentials | Google Account → Security → Third-party apps: remove access for the backup app, then repeat [accounts-setup.md, 6.2](accounts-setup.md#62-google-drive-access-for-the-backup-job). |
| Backup encryption private key (`age`) | It never leaves your computer and password manager. If it's exposed: make a new key pair ([accounts-setup.md, 6.1](accounts-setup.md#61-encryption-key-pair)), update the public key in GitHub, and delete the old backups from Drive once a new one has been made, because the old key can open them. |
| A personal password | Change it at that service now, and anywhere else you used the same password. |

## How leaks are caught

- **On every pull request**, the `secrets` check scans every commit with gitleaks and fails, naming the file and line without printing the value. If it fails on your pull request, the secret is already pushed: follow the steps above, don't just remove the line.
- **Before you push** (optional), run `npm run check:secrets` with gitleaks installed (`brew install gitleaks`). It scans your committed history locally. Without gitleaks it's skipped, and the pull request check is what catches a leak, after the push.
- **When the repository is public**, GitHub secret scanning and push protection also block known key formats on push ([accounts-setup.md, 1.3](accounts-setup.md#13-security-features-when-the-repository-is-public)).

## False alarms

If the scanner flags something that isn't a secret (a fake value in a test, say), change the text so it doesn't look like a real key: shorter, obviously fake (`fake-key`), or built at run time as the security tests do. Only if that's impossible, add a narrow rule to `.gitleaks.toml` with a comment saying why, in its own pull request.
