# Who may create a house: the allowlist

Anyone with a Google account can sign in to Homi, but only people on this list can **create** a house. Everyone else can only **join** one, with an invite link from someone already in it. You keep the list, one per environment, in the database. It is never in the repository: the addresses are personal data.

## Change log

- 2026-12-07: First version (spec 002, task T002; decision #55).

## What the list is

One row per email address in the table `platform.house_creators`:

| Column | Meaning |
| --- | --- |
| `email` | The address the person signs in to Google with, in **lower case** |
| `added_at` | When it was added (filled in automatically) |

The app can't read or change the list; it can only ask "is this person on it?". A change works the next time the person opens Homi. There's no code change or redeploy.

- **Production** (`homi-prod`): your own address, and anyone else you want to let start a household.
- **Test** (`homi-test`) and **local**: the seed puts `nohouse@example.com` on it. `notallowed@example.com` stays off, for testing the "join only" screen.

## Add someone

1. Open [supabase.com/dashboard](https://supabase.com/dashboard) and choose the **`homi-prod`** project.
2. In the left menu, choose **SQL Editor**, then **New query**.
3. Paste this, with their address in place of the example, and press **Run**:

   ```sql
   insert into platform.house_creators (email)
   values (lower('Someone@Example.com'))
   on conflict do nothing
   returning email, added_at;
   ```

   **Expect** one row back. No rows means the address was already on the list.

## See the list

```sql
select email, added_at from platform.house_creators order by added_at;
```

## Remove someone

Removing someone stops them creating **another** house. A house they already created is unaffected.

```sql
delete from platform.house_creators where email = lower('Someone@Example.com')
returning email;
```

**Expect** one row back. No rows means the address wasn't on the list (check the spelling).
