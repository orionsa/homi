# Erasing an account on request

Until erasing exists in the app, someone asks by email to the contact address on the privacy page, and you erase the account by hand **within 30 days** of the request ([privacy.md](../product/privacy.md#until-erasing-in-the-app-exists)). Erasing is permanent: it can't be restored.

## Change log

- 2027-01-02: The assistant part of erasing a member (spec 016), for the in-app erasure to call.
- 2026-12-26: The Google Calendar part of erasing a member (spec 013, T013), for the in-app erasure to call.
- 2026-12-25: The Google Sheets export part of erasing a member (spec 011, T016), for the in-app erasure to call.
- 2026-12-21: The documents part of erasing a member (spec 010, T022), for the in-app erasure to call.
- 2026-12-17: The notifications part of erasing a member (spec 008, T016), for the in-app erasure to call.
- 2026-12-09: First version (spec 004, AC-3.1): confirming the request, and erasing an account without a house.

## 1. Confirm the request is from the account's owner

- The email must come **from the address the account signs in with**. If it comes from anywhere else, reply asking them to write from that address.
- Reply to that address asking them to confirm, and wait for the confirmation. This shows they can read mail sent there, and that the request wasn't faked.
- Note the date of the original request: the 30 days start then.

## 2. Find the account and whether it's in a house

In [supabase.com/dashboard](https://supabase.com/dashboard), open **`homi-prod`** → **SQL Editor** → **New query**, put their address in place of the example, and **Run**:

```sql
select u.id as user_id, m.id as member_id, m.house_id, m.removed_at
from auth.users u
left join identity.members m on m.user_id = u.id
where u.email = lower('Someone@Example.com');
```

- **No rows:** there's no account with that address. Reply saying so.
- **One row with an empty `member_id`:** the account has no house. Go on to step 3.
- **Any row with a `member_id`:** they are, or were, a member of a house. Don't delete anything yet: go to step 4.

## 3. Erase an account without a house

1. **Authentication → Users**, search for the address, open the user, **Delete user**, and confirm.
2. If they were on the list of people who may create a house, remove them too ([house-creators runbook](house-creators.md#remove-someone)).
3. Add the `user_id` from step 2 to the "Homi: erased accounts" note in your password manager, with the date. If a backup is ever restored, delete these users again ([restore-backup runbook](restore-backup.md)).
4. Reply that the account is erased. Their data leaves the nightly backups within 30 days, as old copies are replaced.

## 4. A member of a house

Erasing a member keeps their records in the house, shown as "Deleted member", and removes their name, email and photo from the change history ([what erasing removes](../product/privacy.md#what-erasing-removes)). There isn't a safe procedure for that yet. It comes with the next privacy spec, erasing in the app.

Until then, start a Claude Code session in this repository the same day, and ask it to write and test that procedure. The 30 days leave time for a normal pull request. Today only people you invited are members, so you'll usually know them.

### What notifications already does (spec 008)

When erasing a member is built, its one path calls `notifications.eraseMember(tx, memberId)` in a system transaction (the database function `notifications.erase_member`, service role only). It removes for good the person's devices, their notification list, its deliveries, the types they turned off and their quiet hours, and clears the start of their comments in others' "commented on" notifications. Those notifications then name a "deleted member" once the person's member row is erased. Their audit entries for these tables are removed too, and the comment start is cleared from the audit entries of others' notifications (migration 0029). It's tested in `tests/integration/notifications-removal.test.ts`.

### What documents already does (spec 010)

When erasing a member is built, its one path also calls `documents.eraseMember(tx, memberId)` in the same system transaction (the database function `documents.erase_member`, service role only; migration 0039). It removes for good the documents that were the person's (their passport, their driving licence: only they need them), the snoozes on those documents, and the person's own snoozes on the house's other documents, with the audit entries of all of these. Renewal tasks stay, done ones included, under tasks' own erasure rules; they then show without a link to a document. Other members' documents and snoozes are untouched.

It answers every file path those documents ever had: the current file, every file named in their audit entries (replaced, removed, or dropped when the type became an ID document), and every object stored under each document's folder, `<house>/documents/<document id>/` (a file uploaded whose attaching then failed is in neither of the first two). The erasure path then deletes those paths from the `documents` bucket with the service role, after the transaction commits. Files aren't in the nightly backup, so nothing else holds them. It's tested in `tests/integration/documents-removal.test.ts` (`npm run test:integration -- documents-removal`).

### What google already does (spec 011)

When erasing a member is built, its one path also calls `google.eraseMember(tx, memberId)` in the same system transaction (the database function `google.erase_member`, service role only; migration 0043). It removes for good the person's connections to Google Drive with Homi's encrypted access, the records of the spreadsheets Homi made for them, and their exports and nightly refreshes, with the audit entries of all of these. Other members' are untouched. "Your Homi spreadsheet couldn't be updated" notifications go with `notifications.eraseMember`.

**The spreadsheets stay in the person's own Google Drive**: they're theirs, and Homi can't reach them any more. Say so in the reply. Google isn't asked to revoke Homi's access; if they want it gone there too, they can remove Homi in their Google account, under third-party connections. It's tested in `tests/integration/google-erase.test.ts` (`npm run test:integration -- google-erase`).

### What google does for Calendar sync (spec 013)

The same `google.eraseMember(tx, memberId)` also covers the person's Google Calendar (migration 0048). It removes for good Homi's encrypted access, the connection and the record of what was sent, with their audit entries. Other members' are untouched.

**The "Homi" calendar in their Google account is removed too**, and that needs Google. So a connection that made a calendar stays, marked, until the calendar is gone: the erasure path calls `removeCalendarsAfterResponse()` once the transaction has committed, and the `google-calendar-sync` job tries again every 5 minutes. **This can take up to 24 hours.** After that Homi deletes the connection and its access either way. If Google couldn't be reached in all that time, the calendar is still there, and the person can delete it by hand in Google Calendar: say so in the reply. It's tested in `tests/integration/google-calendar-erase.test.ts` (`npm run test:integration -- google-calendar-erase`).

### What assistant already does (spec 016)

When erasing a member is built, its one path also calls `assistant.eraseMember(tx, memberId)` in the same system transaction (the database function `assistant.erase_member`, service role only; migration 0051). It removes for good the person's Telegram account number and name, their connect links, the record of their messages and what each added, and any open question, with the audit entries of all of these. Other members' are untouched. The tasks, items and expenses they added stay, under each module's own erasure rules.

**The chat itself is in Telegram**, and Homi can't delete it: say in the reply that they can delete it there. What was sent to the AI service is under that service's own rules. It's tested in `tests/integration/assistant-safety.test.ts` (`npm run test:integration -- assistant-safety`).
