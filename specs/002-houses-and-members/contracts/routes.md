# Contract: routes

Addresses added or changed by spec 002. Spec 001's [routes.md](../../001-foundation/contracts/routes.md) still holds for everything else. "Gated" means: when the `houses` release switch is off in production, the address answers "page not found" (FR-027). A gated page for members sends someone without a house to `/no-house` first, so on production (where nobody can have a house while the switch is off) `/members` shows spec 001's "no house" screen rather than "page not found" (found in the release check, 2026-12-09). "Member" means signed in with an active membership; others are sent to `/no-house`, as in spec 001. "Admin" pages show "page not found" to adults, and their actions are refused (AC-6.1).

| Route | Who | Gated | Behaviour | Covers |
| --- | --- | --- | --- | --- |
| `/no-house` | Signed in, no house | Partly | **Switch off:** spec 001's screen. **Switch on:** "Create a house" (only if `may_create_house`), "Join a house", "Restore ‹house›" for each restorable house, and Sign out. Hebrew. | AC-1.1, 1.10, 2.7, 5.3, 5.5 |
| `/new-house` | Signed in, no house, on the allowlist | Yes | The house step: name, emoji grid, cover photo, accent palette with live preview. On save, `createHouse` makes the house and the admin, uploads the cover if one was chosen, then goes to `/setup/you`. Members are sent to `/`; others not on the allowlist get "page not found". | AC-1.2, 1.3, 1.9, 1.10 |
| `/setup/you` | Member | Yes | Display name, photo (Google picture offered), colour. Save or Skip; either way it continues to `/setup/members` for admins who haven't finished it, otherwise to `/`. Saving marks the `you` step finished; Skip doesn't. | AC-1.4, 1.6, 2.3 |
| `/setup/members` | Admin | Yes | Create an invite link (share or copy) and add kids, any number of times. "Done" marks the step finished; Skip doesn't. Then `/`. | AC-1.5, 1.6 |
| `/join` | Signed in, no house | Yes | Paste a link, the whole shared message, or the token; goes to `/join/<token>`. Members go to `/`. Reached from "I have an invite link" on `/no-house`. | AC-2.7 |
| `/join/[token]` | Signed in | Yes | **Valid link, no house:** house name and emoji, inviter's name, Join / Not now. Join → `acceptInvite` → `/setup/you`. **Already in a house:** the one-house message. **Invalid:** "This invite link no longer works. Ask for a new one." Signed-out visitors go to sign-in and come back (spec 001). | AC-2.1–2.6 |
| `/members` | Member | Yes | Active members: photo or initials, colour, name, role. Admins also see: create invite, pending invites with cancel, add kid, and a link to each member's page. | AC-3.1–3.3 |
| `/members/kids/new` | Admin | Yes | Kid form: name, photo, colour, birth date. | AC-3.4 |
| `/members/[id]` | Admin | Yes | **Kid:** edit the profile, or remove. **Adult or admin:** change role, or remove. Removing asks for confirmation. Your own row links to `/profile` instead. | AC-3.4–3.7 |
| `/settings/house` | Member | Yes | Name, emoji, cover photo, accent palette. Admins also see "Delete house" (type the name to enable). | AC-4.1, 5.1, 5.2, 5.6 |
| `/profile` | Member | Partly | **Switch off:** spec 001's language and look. **Switch on:** also display name, photo, colour, and "Leave house" (refused with a message when the only admin or the only member with a login). | AC-3.9, 4.2, 4.3 |
| `/` | Member | Partly | **Switch on:** spec 001's placeholder home, plus the setup checklist card, links to Members and House settings, and the house's cover photo and emoji. | AC-1.7 |
| `GET /photos/[...path]` | Member of the photo's house | Yes | The file, read with the person's own session (storage rules apply), `Cache-Control: private, max-age=31536000, immutable`. Otherwise "page not found". | AC-4.4, 6.2 |
| `GET /photos/google` | Signed in | Yes | The caller's own Google picture, fetched by the server only from `https://*.googleusercontent.com`, at 512 px. 404 when there is none. | AC-1.4 |

**Rules for all new routes**

- Every form posts to a server action that validates input with the identity module's Zod schemas, checks the role, and runs in one user transaction. Errors come back as translation keys, never raw database text.
- Photos are uploaded as part of their form's action: at most 300 KB, WebP or JPEG, checked by Zod and by the bucket.
- Invite tokens appear only in `/join/[token]`, and in the share text when a link is created. The app never logs them: the server log replaces whatever follows `/join/` (`src/lib/log.ts`, T013), and `/join/[token]` asks search engines not to index it.
- "Page not found" on a members-only page (under `src/app/(app)`, which has a loading screen) shows the app's not-found page with status 200: the response has started by the time the page decides. The person sees the same page; addresses outside that group (`/new-house`, `/join/...`, `/photos/...`) answer 404. (Found in T011.)
