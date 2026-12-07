# Restoring a deleted house (after 30 days)

Deleting a house in Homi is never permanent. For 30 days, any of its admins at the time can restore it themselves: they see "Restore ‹house›" on the screen they get without a house. After 30 days the house is still kept, but only you can bring it back. Use this page when someone asks you to.

## Change log

- 2026-12-07: First version (spec 002, task T005).

## Before you start

- **Ask who's asking.** Only restore a house for someone who was one of its members, from the email address they sign in with.
- **What comes back:** the house and everything in it, exactly as it was. Of the members it had when it was deleted, every kid comes back. So does everyone who hasn't joined or created another house since. The others stay "former member" of it.
- **Nobody is told automatically.** Tell the person once it's done.

## Restore it

1. Open [supabase.com/dashboard](https://supabase.com/dashboard) and choose the **`homi-prod`** project.
2. In the left menu, choose **SQL Editor**, then **New query**.
3. Find the house. Paste this, with part of the house's name in place of `Cohen`, and press **Run**:

   ```sql
   select id, name, deleted_at
   from identity.houses
   where deleted_at is not null and name ilike '%Cohen%'
   order by deleted_at desc;
   ```

   **Expect** one row per deleted house with that name. If several match, choose the one whose `deleted_at` matches what the person tells you. Copy its `id`.

4. Restore it. Paste this, with the copied id in place of the example, and press **Run**:

   ```sql
   select identity.restore_house_by_owner('00000000-0000-0000-0000-000000000000');
   ```

   **Expect** "Success. No rows returned". The error "HOMI_NOT_RESTORABLE: no deleted house with this id" means the id is wrong or the house isn't deleted.

5. Check who's back. Paste this with the same id, and press **Run**:

   ```sql
   select display_name, role, removed_at is null as active, removed_reason
   from identity.members
   where house_id = '00000000-0000-0000-0000-000000000000'
   order by display_name;
   ```

   **Expect** `active = true` for the members who came back. Anyone with `active = false` and `house_deleted` had joined another house in the meantime.

6. Tell the person they can open Homi again.

## Undo

If you restored the wrong house, ask one of its admins to delete it again in the app (House settings → Delete house). It comes back the same way.
