# Push keys: making them and adding them to Vercel

Phone notifications (spec 008) are signed with a **push key pair** (also called VAPID keys). Each environment has its own pair: one for **Preview** (pull request previews and the fixed test address) and one for **Production**. Never use the same pair in both, and never change a pair without a reason. A phone that turned notifications on is tied to the pair it was made with, so a new pair means everyone turns notifications on again on that environment.

## Change log

- 2026-12-17: First version (spec 008, T004).

## When

Once, before the first notifications pull request is tested. The app refuses to build in Preview and Production without the keys, so previews fail to build until they're added.

## Steps

1. **Make the Preview pair.** In the project folder run:

   ```bash
   npm run vapid-keys
   ```

   It prints `NEXT_PUBLIC_VAPID_PUBLIC_KEY=…` and `VAPID_PRIVATE_KEY=…`. Nothing is saved to a file, and `git status` stays clean. Keep the terminal open.
2. **Add it to Vercel.** Homi project → **Settings → Environment Variables**. Add three variables with only **Preview** ticked (as in [accounts-setup.md, 4.3](accounts-setup.md#43-environment-variables)):

   | Name | Value | Sensitive |
   | --- | --- | --- |
   | `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | the public key just printed | no (it's public, every browser gets it) |
   | `VAPID_PRIVATE_KEY` | the private key just printed | **yes** |
   | `VAPID_SUBJECT` | the fixed test address, with `https://` and no trailing slash | no |

   Save the private key in your password manager's "Homi" entry too, labelled "push private key (Preview)". Then close the terminal.
3. **Make the Production pair:** run `npm run vapid-keys` again, so it's a different pair, and add the three variables with only **Production** ticked. `VAPID_SUBJECT` is your production URL. Save the private key as "push private key (Production)".
4. **Redeploy** production and open previews: **Deployments → ⋯ → Redeploy**. The public key is built into the app, so only a new build uses it.
5. **Check:** the `preview-environment` check on the next pull request passes (it also checks the three Preview names exist and the private key is Sensitive), and the preview builds.

## Locally

Optional. Without keys the app runs and prints a warning; only phone notifications don't go out. To try them, run `npm run vapid-keys` and put the three lines in `.env.local` with `VAPID_SUBJECT=https://localhost`. A local pair is yours alone; never copy it to Vercel.

## If a private key leaks

Someone with it could send push notifications to devices that turned on notifications in that environment, made to look like Homi's. They can't read anything.

1. Follow [leaked-secret.md](leaked-secret.md): stop the spread first.
2. Make a new pair for that environment (steps 1–2 or 3), replacing **both** the public and private key, and redeploy (step 4).
3. Every device in that environment stops getting notifications until its person turns them on again (profile → Notifications). Tell the house.
