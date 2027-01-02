# Houses and members

The house is the container for everything: members, tasks, events, money, shopping lists, documents and theme. In phase 1, each user belongs to exactly one house. Shared rules (soft delete, audit, language) are in the [overview](00-overview.md#rules-shared-by-every-domain).

## Change log

- 2026-11-30: Created from the agreed product plan.
- 2026-12-03: Homepage before signing in; "Delete my account" in personal settings; an only member's house is erased with their account (product owner).
- 2026-12-04: Tags are part of house settings (product owner).
- 2026-12-07: Only people on an allowlist can create a house; restoring a deleted house; single-use invite links; leaving a house (spec 002, product owner).
- 2026-12-07: The allowlist is kept in the database settings, so a change takes effect at once and the database can check it (spec 002 plan, research R1).
- 2026-12-07: Removing a member stops their recurring income; bills they paid ask for a new payer (spec 003, product owner).
- 2026-12-07: Joining: the invite shows only the house's name and emoji and who sent it; the link can also be pasted on the "Join a house" screen; a joiner starts with a colour no one in the house uses yet (spec 002, T012–T013).
- 2026-12-07: Managing members: a members screen for everyone, with the admin controls only for admins; nobody changes their own role, so the only admin hands over the role by making someone else admin (spec 002, T014–T015).
- 2026-12-16: The house's notification defaults are the default reminder times for new tasks and events (spec 008) (product owner).
- 2026-12-25: In the new look, the house chooses its colours, Ocean or Night blue, in place of an accent colour (spec 012, T013).
- 2026-12-22: Deleting a house offers exporting the money to Google Sheets first (spec 011, accepted with the spec).
- 2027-01-02: The assistant in House settings (only admins turn it on or off), and Telegram in personal settings (spec 016) (product owner).

## Roles

**Member profile:** name, photo, colour, role and language. Kids can also have an optional birth date.

| What they can do | Admin | Adult | Kid (phase 1) |
| --- | --- | --- | --- |
| Log in and use the app | Yes | Yes | No, profile only |
| Create, take and complete tasks | Yes | Yes | No |
| Be "for whom" on a task, or an event participant | Yes | Yes | Yes |
| See and add expenses and income | Yes | Yes | No |
| Use shopping lists | Yes | Yes | No |
| Get budget alerts | Yes | Yes | No |
| Manage members, roles and invites | Yes | No | No |
| Change house settings, categories and theme | Yes | Yes | No |
| Turn the assistant on or off | Yes | No | No |
| Connect their Telegram and write to the assistant | Yes | Yes | No |

**Money is visible to all adults.** Income means each adult's contribution to the household, not their full salary (someone earning ₪20,000 who puts ₪15,000 into the household enters ₪15,000).

## Onboarding

A new house is usable within about two minutes. Every setup step can be skipped and finished later.

**Signing in.** With a Google account: one tap, and the same account is used for Google Calendar sync in phase 2. Before signing in, visitors see the [homepage](privacy.md#public-pages).

**First screen after signing in:** "Create a house" or "Join a house" (with an invite link).

**Who can create a house:** only people whose email is on an allowlist the product owner keeps in the database settings, edited in the Supabase dashboard like release switches (never in the repository). Anyone else sees only "Join a house". Anyone can join with a valid invite link.

**Creating a house: guided steps**

1. **The house.** Name, emoji or icon, cover photo, accent colour (in the new look, the house's colours: [ui-ux.md](ui-ux.md#personalization)).
2. **You.** Display name, profile photo, member colour.
3. **Members.**
    - Invite adults with a link, shared over WhatsApp.
    - Add kids as profiles: name, photo, colour, optional birth date.
4. **Money basics.**
    - Each adult's monthly contribution to the household.
    - A checklist of common recurring bills (mortgage or rent, city tax, electricity, water, internet, insurance) to fill in amounts.
    - Categories start from the default list ([finance.md](finance.md#categories)) and can be edited later.
5. **Shopping.** Build the Supermarket regular items, starting from a suggested list of common items you tick.
6. **Install and notifications.** Add the app to the home screen and allow notifications, with short instructions for iPhone and Android. Without this step, nobody gets notified.

Skipped steps stay as a **setup checklist** card on the Today screen until done.

**Joining a house.** Open the invite link (or paste it on the "Join a house" screen), sign in, see the house's name and emoji and who invited you, join, land in the house. Then set your photo and colour, and do the install and notifications step.

**Invite links** are single-use, one per invited adult, and expire after 7 days. An admin can cancel a link at any time. Someone who joins is an adult; an admin can make them admin. In phase 1, someone who already belongs to a house can't join or create another.

## Managing members

Admins only:

- Invite adults and add kid profiles.
- Change a member's role (admin or adult).
- Remove a member. Their open tasks go back to the open pool. Their recurring income stops, and bills they paid ask for a new payer ([finance.md](finance.md#income)). Their past expenses and history stay, shown as "former member."
- A house always has at least one admin. An admin can hand over the role before leaving.

**Leaving a house:** any adult or admin can leave from personal settings. The only admin hands over the role first. The only member with a login can't leave; they can delete the house instead.

## Settings

**House settings (admins and adults):** name, emoji, cover photo, accent colour (in the new look, the house's colours), categories, stores, shopping lists and their regular items, budgets, tags, notification defaults (the default reminder for new tasks and events, [notifications.md](notifications.md#preferences-and-quiet-hours)), and the [assistant](assistant.md#turning-it-on), which only admins turn on or off.

**Personal settings (everyone):** name, photo, colour, language (Hebrew or English), dark mode, which notifications to receive, quiet hours, connecting [Telegram](assistant.md#turning-it-on), and **Delete my account** ([privacy.md](privacy.md#erasing-your-account)).

**Deleting a house:** admins only, with a strong confirmation (typing the house name). It's a soft delete, so the house can be restored: for 30 days by any of its admins at the time, from the screen they see without a house; after that by the product owner, on request. Members who joined or created another house in the meantime come back as "former member". Before the typed confirmation, the app offers "Export the money to Google Sheets first" ([finance.md](finance.md#export-to-google-sheets)); it doesn't block deleting. The exception: when a house's only member erases their account, the house is erased with it, for good.
