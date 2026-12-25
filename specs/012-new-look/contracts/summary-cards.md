# Contract: summary cards

One pure function and one component per card in `src/app/(app)/(shell)/summary/`. Each function takes what its page already read and returns `null` when there's no card (AC-3.6), otherwise the number, bars, details, sentence and link. Dates and times are the house's. All words are in `messages/he.json` and `messages/en.json`, under `summary`.

**Every card:**

- is above the page's lists and below its section bar, month picker or filters. On Today it's between the house's card and "Waiting for my answer" (AC-6.5);
- has one sentence for screen readers, with the same facts. The bars are hidden from them (AC-3.7);
- cuts a title after two lines, with "…".

## Today

Only while `tasks` is released. From `listToday`.

- **Next:** the first timed thing starting after now, in Today's order.

  | It starts | Big number |
  | --- | --- |
  | in 60 minutes or less | "40 min", rounded up to a whole minute |
  | later | its start time, "16:30" |

- **Same start time as another:** the first in Today's order, and "+1" (or more) beside the title.
- **Details:** title, start time (when the number is minutes), the assignee or participants with avatars, today's date.
- **Nothing left:** the number of things without a time (to-dos, overdue ones, all-day events), "more for today", no title and no link. None of those: no card.
- **Bars:** one per half hour, 07:00–22:00, stretched to the whole hour of anything outside it. A bar is filled when something is on in that half hour: an appointment in its assignee's lighter colour, an unassigned one or an event in `hero-foreground`. Something without an end fills one bar. Two at once: the first in Today's order. The current half hour has a mark under it.
- **Live:** redrawn each minute and on returning to the tab.
- **Link:** the task or event.
- **Sentence:** "Next: dentist in 40 minutes, at 08:30, Noa."

## Money, the month

From `getDashboard`, for the month shown. Not drawn for an empty month, which keeps "Nothing in this month yet".

- **Big number:** the month's expenses, exactly as in the "expenses" tile it replaces, with that tile's note about estimates.
- **With budgets that month:** "₪1,880.00 left in budgets", or "₪240.00 over budget" in a light chip in the danger colour. It comes from `budgets.total`, so it equals the Budgets part (spec 009, AC-4.4).
- **Bars:** 20, for the share of the budgets used; at least one once something is spent, all 20 only from 100%. The estimated or expected part is hatched.
- **Without budgets:** no bars and no "left".
- **The category filter** changes only the list below, as today, so the card stays the whole month.
- **Tiles below:** income, and income minus expenses ("left").
- **Link:** none.

## Tasks, "My tasks"

From the two lists the page shows: "Waiting for my answer" and the accepted tasks.

- **Big number:** how many are due in the current week, Sunday to Saturday; a to-do by its due date, an appointment by its start date. None: no card.
- **Bars:** seven columns with the weekday's letter, today's marked, a block per task, at most four.
- Not on "Open pool", "All tasks" or "Done". **Link:** none.

## A shopping list

- **Big number:** the items on the list, the same count as today. An empty list has no card.
- **In shopping mode:** items in the cart out of all, "7 of 12", with a bar per item up to 20, then 20 shares. It follows ticks at once, before they're saved, as the list does.
- **Details:** who is going shopping, in the existing words.
- **Link:** none.

## Events, "Upcoming"

- **Next:** the first event in the list that hasn't started. A timed one has started at its start time, an all-day one or a range at the start of its first day. None: no card.
- **Big number:** its day of the month. **Details:** weekday, month, time, title, place, participants.
- No bars. **Link:** the event.

## Documents

From the documents shown, so it follows the filters.

- **Which:** the first in "Renew soon", which is soonest first. None: no card.
- **Big number:** `daysToExpiry`; on the day itself, "Today".
- **Details:** name, whose it is, expiry date, who has the renewal in the row's own words.
- **Bars:** 20, for the days left out of its lead days.
- **Link:** the document.

## Not summary cards, but on the same colour (AC-3.9)

`HeroPanel` holds the calendar's week or month switcher, and the amount field of the expense form. They keep their behaviour, labels and errors.
