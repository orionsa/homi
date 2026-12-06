# Restoring a backup

Every night the **Backup** workflow saves an encrypted copy of the production database in your Google Drive (README, "Backups"; [architecture](../architecture/architecture.md#backups)). This page covers three things:

- opening a copy, which only your private key can do;
- the **rehearsal**, which checks that a copy restores completely (done once before any real house exists, FR-037);
- the **real restore**, if the production database is ever lost or damaged.

## Change log

- 2026-12-06: First version (task T037).
- 2026-12-06: Part 1 picks the newest copy's name for you (`$name`), so no example name gets copied by mistake; age's exact refusal message (first rehearsal).

## Before you start

- **Your private key**, the "Homi — backup private key" note in your password manager (setup guide, part 6.1).
- **age** and **rclone**, set up as in the setup guide, parts 6.1 and 6.2.
- **This repository** on your computer, with `npm install` done, and **Docker Desktop** open: the same as for local development.

**A decrypted copy is all of Homi's real data in plain form.** Work only in the `~/homi-restore` folder below, never inside the repository folder. Never attach or share the files. Delete the folder when you're done.

## 1. Get and open a copy

1. Make a private working folder and go into it:

   ```bash
   mkdir -m 700 ~/homi-restore && cd ~/homi-restore
   ```

2. Find the newest copy and remember its name as `$name`. Names start with the date and time in UTC, so the last one is the newest. It prints the name, for example `homi-prod-2026-12-07T003012Z.tar.gz.age`:

   ```bash
   name=$(rclone lsf homi-drive:homi-backups | sort | tail -1) && echo "$name"
   ```

   The following steps use `"$name"`, so run them in the same terminal window. (To open an older copy instead, set `name=` to its name.)

3. Download it:

   ```bash
   rclone copy "homi-drive:homi-backups/$name" .
   ```

4. **Without the key it can't be read.** Try it without the key:

   ```bash
   age --decrypt "$name"
   ```

   age refuses: "the file is not passphrase-encrypted, identities are required". Only the matching private key (an "identity") opens it. Nothing else can open the file either.

5. In your password manager, copy the whole private-key note. Then put it in a file that only you can read:

   ```bash
   (umask 077 && pbpaste > key.txt)
   ```

6. Decrypt and unpack the copy into the `copy` folder:

   ```bash
   mkdir copy && age --decrypt --identity key.txt "$name" | tar -xzf - -C copy
   ```

7. Delete the key file right away. Then copy any other text, so the key is no longer on the clipboard:

   ```bash
   rm key.txt
   ```

8. `ls copy` shows three files: `roles.sql`, `schema.sql` and `data.sql`.

## 2. Rehearsal: check that a copy restores completely

The check restores the copy into a throwaway database on your computer, never into production or your local development database. It then compares, for every table, the number of rows in the copy, in the restored database and in production. It takes about a minute. Its report shows only table names and counts, never data.

1. **Take a fresh copy:** on GitHub, **Actions → Backup → Run workflow**, and wait until it's green. Then do part 1 with that copy. Don't sign in to production until step 5 is done: each sign-in adds rows to production's sign-in tables, and the counts would no longer match.
2. **Get production's connection string:** open the Supabase dashboard, choose **`homi-prod`**, then **Connect**, and copy the **Session pooler** connection string. Replace `[YOUR-PASSWORD]` in it with `SUPABASE_PROD_DB_PASSWORD` from your password manager.
3. In the repository folder, hand it to the check without it showing on screen or staying in your shell history. Run this, paste the string and press Enter (nothing appears as you paste):

   ```bash
   read -rs "SOURCE_DATABASE_URL?Production connection string: " && export SOURCE_DATABASE_URL
   ```

4. Run the check:

   ```bash
   npm run backup:verify -- ~/homi-restore/copy
   ```

5. It ends with a table of counts and the line **"AC-6.3 restore matches source row counts: … tables, … rows."** Forget the connection string:

   ```bash
   unset SOURCE_DATABASE_URL
   ```

6. Copy the table and that last line into the pull request, or your notes. They hold only names and counts. Don't paste anything else from the output.
7. Delete the decrypted copy:

   ```bash
   rm -rf ~/homi-restore
   ```

**If it says "does NOT match"**, it lists each table that differs. If only sign-in tables differ (names starting with `"auth"`, or `"platform"."sign_in_failures"`), someone signed in after the copy was taken: start again from step 1. Otherwise, stop and ask for help. Keep the report, but not the files.

Without `SOURCE_DATABASE_URL` the check still restores the copy and compares it with the copy's own counts. That's useful to check an older copy opens and loads, but it isn't the rehearsal.

## 3. Real restore: production's database is lost or damaged

Do this with help, slowly. It restores into a **new** Supabase project. Your data comes back as it was when the copy was taken; anything changed after that is lost. Everyone has to sign in again.

1. **Create a new project** as in the setup guide, part 2.3 (same region and settings as `homi-prod`). Save its new database password in your password manager.
2. **Get and open the newest copy** (part 1).
3. **Install psql**, the database command line (once):

   ```bash
   brew install libpq
   ```

4. **Load the copy into the new project.** In `~/homi-restore`, hand over the new project's **Session pooler** connection string (as in part 2, step 2, with the new password):

   ```bash
   read -rs "TARGET_DATABASE_URL?New project's connection string: " && export TARGET_DATABASE_URL
   ```

   Then load roles, schema and data in one go. It's all or nothing: if anything fails, nothing is kept.

   ```bash
   "$(brew --prefix libpq)/bin/psql" "$TARGET_DATABASE_URL" --single-transaction -v ON_ERROR_STOP=1 -f copy/roles.sql -f copy/schema.sql -c 'SET session_replication_role = replica' -f copy/data.sql
   ```

5. **Check that nothing is missing.** From the repository folder, compare the new project with the copy:

   ```bash
   SOURCE_DATABASE_URL="$TARGET_DATABASE_URL" npm run backup:verify -- ~/homi-restore/copy
   ```

   It must end with "restore matches source row counts". Then run `unset TARGET_DATABASE_URL`.

6. **Tell the new project which migrations it already has**, so the next merge doesn't apply them again. The versions are the numbers at the start of each file name in `supabase/migrations/` (for example `0001 0002 0003 0004 0005`):

   ```bash
   npx supabase migration repair --status applied 0001 0002 0003 0004 0005 --remote=<new-project-ref> --password "<new password>"
   ```

7. **Turn the scheduled jobs back on.** Copies don't hold them. In the new project's SQL editor, run each `cron.schedule(...)` line that this command prints:

   ```bash
   grep -h "cron.schedule" supabase/migrations/*.sql
   ```

8. **Point everything at the new project**, as in the setup guide:
    - sign-in and address settings (2.4), and the Google provider (3.3);
    - Vault values (4.6);
    - Vercel's production variables (4.3), then redeploy production in Vercel;
    - the GitHub variable `SUPABASE_PROD_PROJECT_REF` and the secret `SUPABASE_PROD_DB_PASSWORD` (part 8).
9. **Check the app:** sign in on production and look at your house and its members. Run the **Backup** workflow by hand, so the next copy comes from the new project.
10. Delete the decrypted copy: `rm -rf ~/homi-restore`.
