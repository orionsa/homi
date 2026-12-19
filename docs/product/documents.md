# Documents and renewals

A small section that keeps track of things that expire and turns each expiry into a task with a due date, so nothing lapses unnoticed. Shared rules are in the [overview](00-overview.md#rules-shared-by-every-domain).

## Change log

- 2026-11-30: Created from the agreed product plan.
- 2026-12-19: One file per document (a PDF up to 3 MB or a photo); "Renewal coming up" to every adult with "Remind me tomorrow" and "Remind me in a week" (spec 010) (product owner).
- 2026-12-19: Whose it is, ID documents, the lead time, renewal states, "Renewed until?", changing and deleting, and Today's renewals (spec 010, accepted with the spec; plan).

## What goes in

Insurance policies (car, home, health, life), warranties, the car's annual test (טסט), driving licences, passports and ID cards, and anything else with an expiry date.

All adults see, add, change and delete the house's documents. Kids have no login; a kid can be whose a document is (their passport).

## Item fields

- **Name and type.** Types: insurance, warranty, car test, driving licence, passport, ID card, other.
- **Whose it is:** one member (kids included), or a car, or neither (the house). A car is a short name typed on the document ("Mazda 3"); names already used are suggested, and there is no separate list of cars.
- **Expiry date.**
- **Optional file:** one per document, a PDF of up to 3 MB or a photo (made smaller on the phone, like task photos). Replacing or removing it means the old file can't be opened any more.
- **Notes.**
- **Optional link to a recurring bill** (the car insurance policy and its yearly payment), shown on both: the document shows the bill, the bill shows the document. A bill that ends or is deleted stops showing on the document.
- **When to start the renewal:** 30 days before the expiry date, changeable per document from 1 to 180 days (a passport may need 90).

**ID documents** (passport, ID card, driving licence): only the expiry date is stored, never a scan. The form has no file for them and says why; their notes carry a hint not to write the document's number. A scan is sensitive, and the reminder is what's needed. Changing a document with a file to an ID type removes the file, after a warning.

## The list

Grouped as **Renew soon** (inside the renewal window), **Later** and **Expired**, each by expiry date, soonest first (expired: most recent first). Each row shows the name, type, whose it is, the expiry date and how far away it is, and who has its renewal task or "open pool", in words, not only by colour. Filters: member, car, type. A document's page also lists its past renewals.

Deleting a document is a soft delete: its open renewal task is cancelled with it, and it can be restored from "Deleted documents" (a renewal task comes back if it's inside its window).

## Turning into a task

Each item creates a to-do due on the expiry date, titled by type: "Renew: Car insurance", "Car test: Mazda 3", "Warranty ends: Fridge" (the words in each person's language). It appears in the open pool when the renewal window starts (**30 days** before the expiry date, unless changed), from 09:00 house time, or at once when a document is saved already inside its window or expired. It can be assigned like any task ([tasks.md](tasks.md)); its for-whom is the document's member.

**Renewal coming up:** when the task appears, every adult gets one notification with "I'll take it", "Remind me tomorrow" and "Remind me in a week" ([notifications.md](notifications.md#renewals)). The adult who saved the document doesn't get it, by the usual rule about your own actions.

**Renewed:** marking the task done asks **"Renewed until?"**. The new date (later than the old one) becomes the document's expiry date, and the next renewal task is created automatically when its time comes. Then "Did this cost anything?" is asked as for any task, except when the document is linked to a recurring bill, which already brings the payment.
- **Skipped**, or done from a notification: the document says "Renewed? Enter the new expiry date" until it's entered.
- **Changing the expiry date on the document** while its task is open: a date whose window has already started moves the task's due date; a later one means it was renewed, and the task is marked done by whoever changed it.
- **Cancelled task:** the document says so and offers "Create the renewal task again"; nothing comes back on its own for the same date.

Today shows the documents inside their window or expired whose renewal isn't done ([ui-ux.md](ui-ux.md#today-screen)).
