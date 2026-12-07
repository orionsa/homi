# Research: Houses and members

Decisions behind [plan.md](plan.md), checked against the code on `main` on 2026-12-07 (after spec 001 and PR #58). Spec 001's decisions ([research.md](../001-foundation/research.md)) still hold; this file only adds what spec 002 needs. No new dependency is needed.

## R1. Where the allowlist of house creators lives

- **Decision:** a table in the database, `platform.house_creators` (one row per email address, stored in lower case), edited by the product owner in the Supabase dashboard, exactly like release switches. No app role can read it; one function, `platform.may_create_house()`, answers "is the signed-in person's email on the list?" Each environment has its own list: production's holds real addresses, the test and local lists hold the seeded `example.com` logins.
- **Rationale:**
  - **Takes effect at once.** AC-1.10 says adding someone works "on their next visit, without a new release". A Vercel setting only takes effect after a redeploy.
  - **Checked twice.** The database can enforce it (constitution III: rules are enforced in the app and in the database). A Vercel setting is invisible to the database.
  - **Private.** Like the hosting settings, it is never in the repository. The addresses are personal data, and so are the sign-in emails already stored in the same database. Both are covered by the encrypted backup.
- **Product doc:** [houses-and-members.md](../../docs/product/houses-and-members.md) said "in the hosting settings". This plan changes that to "in the database's settings, edited in the Supabase dashboard". The product owner confirms this when approving the plan.
- **Alternatives:** a Vercel environment variable (needs a redeploy, and the database can't check it); a list in the repository (the repository is public).

## R2. How a newcomer creates or joins a house

- **Decision:** two database functions, `identity.create_house(...)` and `identity.accept_invite(...)`. Each does its whole job in one step and checks everything itself:
  - **Creating:** the allowlist, and that the person has no house; then it inserts the house and its first member, the admin.
  - **Joining:** that the link is valid and the person has no house; then it locks the invite, inserts the member as an adult and marks the link used.

  Both are `security definer` with an empty `search_path`, like spec 001's platform helpers. They are granted only to signed-in people.

  Everything else goes through ordinary table writes from the identity module, under row-level security and the rules in R3: changing a house, adding kids, roles, invites, removing, leaving and deleting.
- **Rationale:**
  - Row-level security only lets members of a house write to it, and a newcomer isn't a member yet. Something has to make the first member, and it must not be a general hole in the rules.
  - Two small functions are easy to review and to test with pgTAP.
  - The `identity` schema isn't exposed through Supabase's public API (`supabase/config.toml`: `public` and `graphql_public` only). So these functions, like the tables, are reached only by our server code.
- **Alternatives:**
  - Doing these steps with full database access (the service role): forbidden while handling a person's request (spec 001, FR-050).
  - An insert rule that lets anyone add a house: it would let anyone write a house row outside the founding step.

## R3. Role rules in the database

- **Decision:** spec 001's standard policies already limit every row to members of its house. On top of them:
  - **Helper:** `identity.is_admin_of(house)`, like `platform.is_member_of`.
  - **Invites:** restrictive policies let only admins of the house read, create or cancel invites.
  - **Setup steps:** a restrictive policy lets a member mark only their own "you" step, and only admins mark the "members" step.
  - **Members:** a trigger, `identity.check_member_change`, runs before every insert and update made by a signed-in person (database role `authenticated`). It allows exactly:
    - **Self:** your own display name, photo, colour, language and look; leaving (R6).
    - **Admins:** adding kids; changing a kid's name, photo, colour and birth date; changing an adult's role between admin and adult; removing anyone.

    Anything else is refused with a named error the app turns into a translated message. Founding functions (R2) and the seed run as other database roles, so the trigger lets them through.
  - **Houses:** column permissions allow updating only name, emoji, cover photo, accent palette and `deleted_at`. A trigger, `identity.check_house_change`, allows `deleted_at` only for admins.
  - Spec 001's interim rule (members may update only their language and theme, `members_update_own_row`) is replaced by the trigger.
- **Rationale:** a policy can't see which columns a change touches; a trigger can, and keeps the rules in one readable function with a test per rule (AC-6.1, SC-004).
- **Alternatives:** column grants only (can't tell "my row" from "a kid's row"); one function per action (business logic moves from the module into SQL, against spec 001's R2).

## R4. A house always has an admin

- **Decision:** a trigger, `identity.keep_an_admin`, runs after any change to a member's role, `removed_at` or `deleted_at`.
  - It first locks the house's row (`select … for update`), then counts the house's active admins, and refuses the change if none is left.
  - It skips the count for a deleted house, whose members are all removed with it (R7).
- **Rationale:** two admins demoting or removing each other at the same moment (AC-3.6, SC-005) are put in a queue by the lock. The second count runs after the first change is committed, sees it, and refuses. Postgres' default isolation level runs each statement on a fresh view of the data, so this works without changing it.
- **Alternatives:** checking in the app only (a race lets both through); a stricter isolation level for every request (retries everywhere).

## R5. Invite links

- **Decision:**
  - **The link:** `<app address>/join/<token>`, where the token is 32 random bytes (Node's `crypto.randomBytes`) written in URL-safe base64.
  - **What's stored:** only the token's SHA-256 hash (`identity.invites.token_hash`). The identity module hashes in one place before calling the database. The admin sees the link once, when it's made; a lost link is replaced with a new one.
  - **Single use and expiry:** a link is used when `used_at` is set. `expires_at` is 7 days after it was made.
  - **Sharing:** the phone's share sheet (Web Share API) with a translated message, and "Copy link" as the fallback.
  - **Opening a link:** `/join/[token]` needs sign-in like every page (spec 001 sends people to sign-in and back). It shows the house name, emoji and the inviting admin's name through `identity.invite_preview(token_hash)`. That function returns nothing for any invalid link, so every invalid case looks the same (AC-2.4, FR-008).
  - **Two people at once:** `accept_invite` locks the invite row, so only the first person joins (AC-2.6).
- **Rationale:** 256 random bits can't be guessed, so links need no rate limit. Storing only the hash means a database copy, such as a backup, holds no working links.
- **Known exposure:** the token is in the address. Vercel's request log keeps addresses for 1 hour, and the referrer policy keeps the path from other sites. The link is single-use and dies after 7 days, which we judge acceptable.
- **Alternatives:** a short code typed by hand (guessable, needs rate limiting); a reusable house link (anyone who sees it can join until it's cancelled).

## R6. Removing, leaving and "former member"

- **Decision:** `identity.members` gains `removed_by` and `removed_reason` (`removed`, `left` or `house_deleted`) next to spec 001's `removed_at`.
  - A removed member's row and everything that points to it stay.
  - Spec 001's unique index (one active house per login) already ignores removed members, so the person can create or join a house again, as a new member.
  - Lists and pickers show active members only. Where a name is shown for history, `getMemberLabels` returns the name with a "former member" flag.
  - Leaving is the member's own update of `removed_at` with reason `left`. The trigger refuses it for the only member with a login (FR-015); R4 refuses it for the last admin.
- **Rationale:** a removed person keeps their place in history (AC-3.7) and loses access at once. Row-level security (`platform.is_member_of`) and `getCurrentMember` already ignore removed members (AC-3.8).

## R7. Deleting and restoring a house

- **Decision:**
  - **Deleting:** soft delete of the house (`deleted_at`, admins only, R3). A trigger then marks every active member `removed_reason = 'house_deleted'` with the same time. So the house disappears for everyone and its links stop working (`invite_preview` ignores deleted houses), and its people can create or join another house.
  - **Restoring in the app:** `identity.restorable_houses()` lists houses deleted under 30 days ago in which the caller was an admin removed with the house. The caller must have no house now. `identity.restore_house(house)` checks the same and then:
    - brings the house back;
    - brings back every member removed with it whose login has no other house, plus every kid;
    - leaves the others as "former member" (AC-5.4).

    Both functions are `security definer`, because a removed member can't see the house any more.
  - **Restoring after 30 days:** `identity.restore_house_by_owner(house)` does the same without the 30-day and caller checks. It isn't granted to any app role. The product owner runs it in the Supabase SQL editor, following `docs/runbooks/restore-house.md` (AC-5.5).
- **Rationale:** the trigger keeps "who was in the house when it was deleted" in the data, so restoring is exact. Spec 001's rule that nothing in a deleted house can be restored before the house itself still holds.

## R8. "Who did it" for founding changes

- **Decision:** spec 001 stamps `created_by` and the audit log's actor with `platform.current_member_id()`. While a house is being created or joined, that member doesn't exist yet, so the actor would be empty. The founding and restoring functions (R2, R7) set a transaction-local setting, `homi.acting_member_id`, to the new member's id. `platform.current_member_id()` falls back to it when the person has no active member, so these audit entries name the member too (AC-6.4).
- **Rationale:** a one-line change to an existing helper, instead of a second audit path. Nobody else can set it: the setting ends with the transaction, and only our server code runs SQL.

## R9. Photos

- **Decision:**
  - **Where:** Supabase Storage, one private bucket `photos`. The bucket itself refuses files over 300 KB and anything but `image/webp` and `image/jpeg` (FR-018, SC-008).
  - **Paths:** `<house id>/members/<member id>/<random id>.<ext>` and `<house id>/house/<random id>.<ext>`.
  - **Who can read and write:** policies on `storage.objects` let members of the house read; let a member upload their own photo; let admins upload kids' photos; let any member upload the cover (AC-4.4, AC-6.2).
  - **Making it smaller, on the phone:** our own small helper in `src/lib/photos/resize.ts`, no library. The browser decodes the picture and draws it at most 512 px (member) or 1600 px (cover) on its longest side. It is saved as WebP, or JPEG where the browser can't make WebP (Safari), lowering quality until it fits. iPhones hand the page a JPEG of HEIC photos when the file input asks for images.
  - **Uploading:** a server action (Zod checks type and size), with the person's own session, so the storage policies apply. Then the module saves the path.
  - **Showing:** through our own address, `/photos/<path>`. It reads the file with the person's session and caches it privately for a year, since each upload gets a new name. The page's content security policy (`img-src 'self'`) stays as it is.
  - **Old photos:** replaced photos stay in storage, like every other soft delete.
  - **Google picture:** the "you" step shows the person's Google picture through `/photos/google`. The server fetches it only from `https://*.googleusercontent.com`, at 512 px, under 300 KB, JPEG. If they keep it, it's copied into the bucket like any upload. Test logins have no Google picture, so they see initials (spec edge case).
- **Known gap, for the product owner:** spec 001's nightly backup copies the database, not Storage, so photos aren't backed up. After a restore, people without their photo file show initials. **Proposal:** accept this in phase 1 and record it in the decision log; a later change could add Storage to the backup job.
- **Alternatives:** signed Storage addresses in pages (opens `img-src` to the Supabase address, and the addresses expire inside cached pages); an image library such as `browser-image-compression` (a dependency for about 40 lines of code).

## R10. Setup checklist

- **Decision:**
  - **Data:** a table `identity.setup_steps` holds one row per finished step: house, step name and, for personal steps, the member. Spec 002 has two steps, `you` (per member) and `members` (per house). Later specs add theirs to a list in the identity module.
  - **The card:** on the placeholder home screen, listing unfinished steps for this person. It disappears when none is left.
  - **The house step** is finished by creating the house (FR-004), so it is never on the checklist. The spec is amended to say so (FR-005, AC-1.7).
- **Consequence:** when a later spec adds a step, houses that had finished setup see the card again with just that step. The product owner can decide otherwise in that spec.

## R11. Screens, forms and the release switch

- **Decision:**
  - **Forms:** server actions, as in spec 001's profile. Each validates its input with the identity module's Zod schemas and returns either success or a translated error key.
  - **Errors:** the database's named errors (R3, R4) map to translated messages ("make another adult admin first"), never to raw text.
  - **Accent colour preview:** the house step switches the page's `data-palette` in the browser as you choose, so it shows at once (AC-1.3).
  - **Release switch:** the feature has its own switch, `houses` (FR-027). While it's off in production:
    - `/no-house` keeps spec 001's screen;
    - every new page answers "page not found";
    - the profile shows only language and look.
  - **Language:** screens for people without a house are in Hebrew, as in spec 001.
- **Routes:** [contracts/routes.md](contracts/routes.md).

## R12. Emoji and member colour

- **Decision:**
  - **House emoji:** chosen from a grid of 24 suggested house emojis, or typed with the phone's emoji keyboard. It's valid when it is exactly one grapheme (`Intl.Segmenter`) containing an emoji character (`\p{Extended_Pictographic}`), and the database caps it at 16 characters.
  - **Colours:** the colour picker shows the 12 member colours and preselects the lowest-numbered one no active member of the house uses (colour 1 if all are taken).
- **Rationale:** no emoji-picker library. The phone's own keyboard already has every emoji.

## R13. Telling specs apart in test names (open since decision #51)

- **Decision:**
  - **Naming:** tests for spec 002 and later start their names with the spec number, for example `"002 AC-2.4 an expired link shows one message"`. An id preceded by a spec number counts for that spec; a bare id counts for spec 001 only, so spec 001's tests stay as they are.
  - **When a criterion must be covered:** once a ticked task in that spec's `tasks.md` lists it under **Covers**, and every criterion once all its tasks are ticked. Until then, a criterion with no test is listed as "not built yet" without failing.
  - Built as the first task of this spec, with tests, as a new decision-log entry replacing #51 and #53 for these points.
- **Rationale:** criteria are checked as they are built, task by task, instead of the whole spec failing from its first task. The spec number is short, readable in test output and the same in every kind of test.
- **Alternatives:** renaming spec 002's criteria (`AC-H1.1`; ids that read differently in every spec); separate test folders per spec (end-to-end and database tests are grouped by screen and table, not by spec).

## R14. Test data and tests

- **Decision:**
  - **Seed:** the existing `nohouse@example.com` goes on the local and test allowlists. One new login, `notallowed@example.com`, stays off them (AC-1.10). Spec 001's houses stay as they are.
  - **pgTAP:** every trigger and policy rule in R3–R8, including the simultaneous-admin case with two connections run from an integration test.
  - **Integration tests:** every identity command as admin, adult, another house's member and a newcomer (SC-003, SC-004).
  - **End-to-end:** each user story's flow, at phone size in both languages, with two browser contexts for the invite.
  - **Test names:** start with `002 AC-…` (R13).
