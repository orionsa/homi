# Homi — Product Overview

Homi (הומי) is one app where a household manages its tasks, events, shopping and money, replacing today's mix of Google Sheets, WhatsApp groups and Google Calendar.

This is the main product document. It holds the vision, the rules shared by every domain, how the domains connect, and the phases. Each domain's details live in its own document (see [Domain documents](#domain-documents)); this document links to them instead of repeating them.

## Change log

- 2026-11-30: Created from the agreed product plan.
- 2026-12-03: Erasing an account is the one exception to soft delete; new [privacy.md](privacy.md) (product owner).
- 2026-12-04: Tags on expenses and refunds linked to an expense, both in phase 1, milestone 2 ([finance.md](finance.md#tags)) (product owner).
- 2026-12-07: Money moved ahead of the everyday features: milestone 1 is now houses and money, milestone 2 daily use (spec 003) (product owner).
- 2026-12-22: Phase 1 ends with the dashboard and documents. The weekly digest and small celebrations move to a new phase 3, after some real use (themes and dark mode were built in phase 1). Phase 2 starts with export to Google Sheets, then Google Calendar sync, then import from Google Sheets (product owner).
- 2027-01-02: Phase 3 gets an assistant in Telegram: write in your own words and Homi adds it ([assistant.md](assistant.md), spec 016). "Quick add by typing a sentence" moves there from "Later" (product owner).

## The problem

Expenses live in a Google Sheet per month. Tasks and expense notes live in WhatsApp groups and are copied to the sheet by hand. Appointments are placeholders in the calendar. Nothing is connected, and the copying is manual.

## Who it's for

2–3 houses in the first phase. In each house, mainly two adults use the app. Kids are profiles without a login.

## What success looks like

After three months, the house uses Homi instead of Sheets, WhatsApp and the calendar for tasks, expenses and shopping.

## Constraints

- No money spent on technology or infrastructure in phase 1.
- A web app designed for phones first, installable to the home screen (which is also what makes notifications work on iPhone).
- Hebrew by default (right-to-left), English available per user.
- One currency: ILS.
- All money is entered by hand. No bank connections, no scraping.

## Principles

- **Faster than WhatsApp.** Adding an expense, a task or a shopping item takes a few seconds.
- **One place, connected.** The domains feed each other (see [How the domains connect](#how-the-domains-connect)).
- **Nothing silently wrong.** Estimates are labelled as estimates. Changing anything recurring asks "just this one" or "from now on."
- **Personal.** Profile photos, a colour per member and a house theme.
- **Your data is never trapped.** Export to Google Sheets is planned for phase 2 (see [Data portability](#data-portability)).

## Rules shared by every domain

These rules apply everywhere; domain documents do not repeat them.

- **Soft delete.** Everyday deleting is never permanent. A deleted item is hidden from everyone but kept, with who deleted it and when, and can be restored. This includes deleting a whole house.
- **The one exception: erasing an account.** Someone who deletes their account is erased for good, with their name and photo removed from what stays in the house ([privacy.md](privacy.md#erasing-your-account)).
- **Who changed what.** The app records every change: who, when, and what changed.
- **Any adult can edit or delete** any task, event, expense or list item in their house.
- **"Just this one" or "from now on."** Editing anything recurring (tasks, bills, income) asks which. Past occurrences are never changed automatically, but each can be edited on its own.
- **Money** is shown as ₪ with thousands separators. A month is a calendar month (1st to last day).
- **Dates** are shown as day/month/year.
- **Language:** Hebrew by default, English per user.

## Glossary

| Term | Meaning |
| --- | --- |
| House | The container for everything: members, tasks, events, money, lists, documents, theme. |
| Member | A person in a house: admin, adult or kid. Kids have no login in phase 1. |
| Deleted member | How records stay in a house after the person who made them erased their account: no name, no photo. |
| Task | A job with one optional owner (assignee) and a status. Either an **appointment** (fixed time) or a **to-do** (optional due date). |
| Open pool | Tasks with no assignee, waiting for someone to take them. |
| Event | Something the household attends (vacation, dinner). Has participants, no owner, no status. |
| Expense | Money spent, entered by hand or created from a shopping trip, task or recurring bill. |
| Recurring expense | A bill set up once that repeats (mortgage, electricity, insurance). |
| Estimate | The expected amount of a variable bill before the real bill arrives. |
| Must / nice-to-have | Every expense is marked as essential or not. |
| Tag | A name the house puts on expenses that belong together across categories and months ("Greece 2026"), to see what they cost in total. |
| Refund | Money back for an expense. Belongs to that expense, takes its category and tags, and lowers its month's spending. Not income. |
| Regular items | The items a recurring shopping list always starts with. |
| Cycle | One round of a recurring shopping list, from a fresh list to "Finish shopping". |
| Renewal | A document's expiry turned into a task. |

## How the domains connect

| From | To | What happens | Details in |
| --- | --- | --- | --- |
| Task marked done | Finance | The app asks "Did this cost anything?" and opens a prefilled expense. | [tasks.md](tasks.md#from-task-to-expense) |
| Shopping finished | Finance | The must and not-must amounts become expenses in the list's category. | [shopping.md](shopping.md#the-cycle-of-a-recurring-list) |
| Document nearing expiry | Tasks | A renewal to-do appears in the open pool. | [documents.md](documents.md#turning-into-a-task) |
| Event | Tasks | Ordinary tasks can be linked to an event. | [events.md](events.md#event-fields) |
| Member removed | Tasks | Their open tasks return to the open pool. | [houses-and-members.md](houses-and-members.md#managing-members) |
| Member removed | Finance | Their recurring income stops; bills they paid ask for a new payer. | [finance.md](finance.md#income) |
| Anything notable | Notifications | Push notification plus the in-app list. | [notifications.md](notifications.md#catalog) |

## Domain documents

- [Houses and members](houses-and-members.md) (including onboarding)
- [Tasks](tasks.md) (including the calendar)
- [Events](events.md)
- [Finance](finance.md)
- [Shopping](shopping.md)
- [Documents and renewals](documents.md)
- [Notifications](notifications.md)
- [UI/UX and theme](ui-ux.md)
- [Privacy and your account](privacy.md) (public pages, privacy policy, erasing an account)

## Phases

Phase 1 covers everything needed to stop using Sheets, WhatsApp and the calendar, built in three milestones (all built by 2026-12-22). Money comes first after houses, because the monthly Sheet is the biggest manual chore; the everyday features follow.

**Phase 1, milestone 1: houses and money**

- Onboarding, houses, members and roles
- Expenses, recurring expenses and income, with simple month totals
- Categories (default list plus your own) and stores
- Tags on expenses (what a trip or project cost) and refunds linked to an expense

**Phase 1, milestone 2: daily use**

- Tasks, events and in-app calendar (week and month view)
- Shopping lists
- Notifications and the Today home screen
- Shopping trip creates expenses; a finished task can create an expense

**Phase 1, milestone 3: overview**

- Finance dashboard and monthly budgets
- Documents and renewals
- House themes and dark mode (built with the foundation and houses)

**Phase 2**

In this order first:

1. Export to Google Sheets
2. Google Calendar sync
3. Import of past months from Google Sheets

Then, in an order still to choose:

- Kids log in with their own limited view
- "For whom" on expenses shown in the app (the data is saved from phase 1)
- A "what actually left the account" view of each month
- Remaining balance on loans and mortgage
- "Do the shopping" as a task linked to a list
- Item prices and real store price comparison
- Sub-categories
- One person in more than one house
- Receipt photos on expenses
- Events: linked expenses with a total cost per event, and packing lists

**Phase 3: changes after real use**

What the house asks for once it has lived with Homi for a while (so far, the assistant), plus two things held back for it:

- An assistant in Telegram that adds what you write to it ([assistant.md](assistant.md), spec 016)
- Weekly digest ([notifications.md](notifications.md#weekly-digest))
- Small celebrations ([ui-ux.md](ui-ux.md#personalization))

**Later, if needed:** more than one currency, confirming attendance at events, yearly events (birthdays, anniversaries), events shared with another house.

**Not planned:** points or allowance for kids' chores.

## Data portability

Phase 2 builds this, export first, then import (after Google Calendar sync). The goal is fixed: you can always leave with your data, and bring old data in.

- **Export to Google Sheets (phase 2).** One sheet per month, laid out like the current sheets: expenses by category, income and totals. One-time, or an ongoing copy kept up to date as a working backup. Details: [finance.md](finance.md#export-to-google-sheets) (spec 011).
- **Import from Google Sheets (phase 2).** A step-by-step matcher: pick the sheet, say which column is the amount, the category and the date, map old category names to the app's categories, preview before saving.
