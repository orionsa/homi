# Release switches: showing a finished feature in production

Every merge goes to production, so a feature that isn't finished yet is hidden there by its **release switch**. Locally and on preview links every feature is always on; only production reads the switches. Use this page when you've approved a finished feature and want it live, or when you need to hide one again.

## Change log

- 2026-12-02: First version (task T028).

## What a switch is

One row per feature in the database table `platform.release_switches`:

| Column | Meaning |
| --- | --- |
| `feature` | The feature's name, for example `foundation` |
| `enabled_in_production` | `false`: hidden in production (its pages say "page not found", links to it don't show). `true`: live. |
| `updated_at` | When it was last changed (filled in automatically) |

Each feature's row is added, switched off, by a migration in the feature's first pull request. The app can only read switches; only you can change them, from the Supabase dashboard.

## Turn a feature on (or off) in production

A change takes effect on the next page someone opens. There's no code change or redeploy.

1. Open [supabase.com/dashboard](https://supabase.com/dashboard) and choose the **`homi-prod`** project. Don't choose `homi-test`: previews ignore switches anyway.
2. In the left menu, choose **SQL Editor**, then **New query**.
3. Paste this, with the feature's name in place of `foundation`. Use `true` to turn it on, `false` to hide it again:

   ```sql
   update platform.release_switches
   set enabled_in_production = true
   where feature = 'foundation'
   returning feature, enabled_in_production, updated_at;
   ```

4. Press **Run**. **Expect** one row back, showing the new value and the current time. No rows means the name is misspelt or the feature's migration hasn't reached production yet. Check the list with:

   ```sql
   select * from platform.release_switches order by feature;
   ```

5. Open the production site, reload, and check the feature appears (or is gone).

You can also use **Table Editor**: pick the `platform` schema in the schema menu at the top of the table list, open `release_switches`, and double-click the `enabled_in_production` cell. The SQL above is safer, because it shows exactly which row changed.

## Turned one on by mistake?

Run the same query with `false`. The feature disappears again on the next page load. Nothing a member did meanwhile is lost: their data stays in the database, it just isn't shown.

## For developers

- Gate a page with `await requireReleased("feature")` at its start, and show links only when `await isReleased("feature")` (`src/lib/release.ts`).
- A new feature adds its name to `FEATURES` in `src/lib/release.ts` and a migration inserting its row with `enabled_in_production = false`.
