# Finance

Finance replaces the monthly Google Sheet: every expense and income takes seconds to enter, and the monthly picture is complete even before bills arrive. A month is a calendar month. Currency is ILS. Shared rules are in the [overview](00-overview.md#rules-shared-by-every-domain).

## Change log

- 2026-11-30: Created from the agreed product plan.
- 2026-12-04: Tags on expenses, to see what a trip or project cost across categories and months; refunds linked to an expense instead of counted as income; amounts in other currencies are entered in shekels (product owner).
- 2026-12-07: Confirmed payment methods, the refund limit, tag names ignoring case and tags not passed on by recurring bills; a spread bill says which months it covers; a removed member's recurring income stops; fixed bills are confirmed with "Paid" (spec 003) (product owner).
- 2026-12-08: A bill's amount is per payment; a real bill sets the amount for later estimates; deleting the expense of a paid bill puts the payment back to waiting (spec 003 plan, for the product owner to confirm).
- 2026-12-18: Budget alerts count real spending only; the dashboard replaces the month summary at the top of the money screen; upcoming large expenses are yearly and every-2-months bills in the next 3 months (spec 009) (product owner).
- 2026-12-18: Budget changes apply from the current month on; removing has Undo; hidden categories keep their budget; the trend ends at the picked month; budgets largest share first with a total; store averages from shopping trips; tags' all-time totals; upcoming only on the current month (spec 009, accepted with the spec; plan).
- 2026-12-18: More charts: comparing a month with the previous month and the same month last year, a page per category over 12 months, charts on a tag's page, and a year view (spec 009) (product owner).
- 2026-12-19: From the first test round of spec 009: the description and tags are always shown on an expense's form (still optional); must is green and nice-to-have red; each category has a colour of its own, so a house has at most 24 categories; moving to another month keeps the expense list's category filter and the comparison (product owner).
- 2026-12-25: The export covers up to 10 years; older money is explained, not cut off (spec 011) (product owner). A spreadsheet kept up to date then stays as it was until the date is corrected, and the adult is told after 3 nights (product owner). "Keep it up to date" moves over to a new export (product owner).
- 2026-12-22: Export to Google Sheets: Export now and Keep it up to date, per adult, money only, every month (spec 011) (product owner); its layout and the accepted defaults (spec 011, accepted with the spec; plan).
- 2027-01-01: Recurring income is in a new month's income and balance as soon as the month begins, whenever a money screen is opened (product owner).
- 2027-01-02: The month's expenses are in two cards, the recurring ones at the bottom; the recurring bills screen shows what the bills cost per month by category (product owner).
- 2027-01-02: Import from Google Sheets: a past month at a time, with a check of unsure rows and a preview before anything is saved (spec 015) (product owner).

## Expenses

**Quick add takes under 5 seconds:** amount, category, must or nice-to-have, save. Everything else has a default or is optional.

**The description and tags are always on the form**, under must or nice-to-have, because almost every expense has a description; both stay optional. The rest (date, payer, payment method, store, for whom) is under "More details".

**Amounts are always in shekels.** For a payment in another currency, enter the shekel amount that was charged; the original amount can go in the description.

| Field | Required | Default or note |
| --- | --- | --- |
| Amount (₪) | Yes | |
| Category | Yes | |
| Must or nice-to-have | Yes | Must |
| Date | Yes | Today |
| Paid by | Yes | Me |
| Payment method | No | Credit card, cash, bank transfer, other; no default |
| Description | No | Free text. For a payment in another currency, also the original amount ("€420") |
| Tags | No | Any number, from the house's tag list ([Tags](#tags)) |
| Store | No | Filled in automatically from shopping trips |
| For whom | No | Saved in phase 1, shown in the app in phase 2 |
| Came from | Automatic | Manual, shopping trip, task or recurring bill, with a link back |

## Recurring expenses

Mortgage, rent, city tax, bills, insurance and loans are set up once.

- **Fields:** name, amount, category, must (default yes), payer, payment method, start date, optional end date (for loans).
- **How often:** monthly, every 2 months, or yearly.
- **Fixed or variable amount.** Fixed amounts (mortgage) count in their month as "expected" from its first day, and become a real expense when an adult taps "Paid". Variable amounts (electricity) show an **estimate** based on the last bill until the real bill is entered.
- **How it's counted (set per bill):**
    - **In the month paid** (default for yearly bills): car insurance shows as one expense in March.
    - **Spread over the months it covers** (default for every-2-months bills): electricity is split across the months it covers. Each spread bill says which months those are: the months before the month it's paid in (default, for bills charged after use, like electricity) or the payment month and the following ones (for bills paid in advance).
- **The amount is per payment,** also for a spread bill: electricity is "₪840 every 2 months", which the app also shows as ₪420 a month.
- **Entering the real bill:** enter the amount and which months it covers; it replaces the estimates. Example: the estimate was ₪420 for each of January and February. The bill paid in March is ₪900, so January and February each become ₪450. The bill's amount becomes ₪900 from the next payment on, so later estimates are ₪450 a month.
- **"Paid" by mistake:** deleting the expense a bill payment became puts that payment back on "Bills waiting for you". Restoring the expense marks it paid again, unless it was paid again in the meantime.
- **Changes** ask "just this one" or "from now on."
- **Loans and mortgage** are recurring expenses with an end date. Remaining balance comes in phase 2.
- Estimates are always marked as estimates, in lists and on the dashboard.
- **By category:** beside the list of recurring bills, the same pie chart as the dashboard's, with each category's average per month: ₪840 every 2 months counts as ₪420, and a yearly ₪3,600 as ₪300. Variable amounts are drawn as estimates, and bills that have ended don't count. Tapping a category shows only its bills.

## Income

- **Recurring income:** each adult's monthly contribution to the household, plus regular household income such as child allowance (קצבת ילדים). Added automatically as soon as the month begins, so the month's income and balance always include it; can be changed for "just this month" or "from now on." When an adult leaves or is removed from the house, their recurring income stops after that month; bills they paid keep running and ask for a new payer.
- **One-off income:** bonuses, gifts. Each has an amount, date, member and description.
- Refunds aren't income: they belong to the expense they refund ([Refunds](#refunds)).

## Refunds

Money back for something already paid, such as a cancelled flight or a returned item. A refund always belongs to one expense; it isn't income.

- **Added from the expense:** open the expense → **Refund**. Fields: amount, date received (default today) and an optional description.
- **Takes the expense's category, must or nice-to-have and tags.** If those change on the expense, its refunds follow.
- **Counted in the expense's month, not the month it arrives.** A ₪3,000 flight paid in February and refunded in April lowers February's spending, category total and budget by ₪3,000. So a past month can change when a refund arrives.
- **Partial refunds:** an expense can have several refunds, but together they can't be more than the expense.
- **Shown on the expense:** the amount paid, the amount refunded and what it finally cost. Lists and the dashboard use what it finally cost.

## Tags

Tags group expenses that belong together across categories and months, such as a trip ("Greece 2026"), a renovation or a celebration. Categories still say what kind of spending it was: the Greece flights are Leisure, and the tag shows what the whole trip cost, even when it was paid over several months.

- **The house's tag list:** any adult can create a tag while adding or editing an expense, by typing a new name, or pick an existing one by typing a few letters. Names are unique in the house, ignoring upper and lower case.
- **Any number per expense:** for example "Greece 2026" and "Gifts". Tags are optional and not part of quick add.
- **Added any time:** to a new expense, or later to any expense, including ones created by a shopping trip, a task or a recurring bill. Each expense is tagged on its own; a recurring bill doesn't pass tags to its future expenses.
- **Refunds count:** a refund takes its expense's tags, so a tag's total is what was finally paid.
- **Archiving:** when the trip is over, archive the tag. It no longer appears when picking tags, but stays on its expenses and in the tag's page. A tag can be renamed. A tag that's on any expense can't be deleted, only archived, like a category.
- **The tag's page:** what it finally cost in total; split by category (a pie chart), by month (columns) and by must or nice-to-have; and the list of its expenses with their refunds.
- **Totals are per tag.** An expense with two tags is counted in both tags' totals, so tag totals are never added together.

## Categories

One level in phase 1; sub-categories in phase 2. Each house starts with this list and can add, rename, hide and reorder categories. A category in use can't be deleted until its expenses are moved to another one.

**Each category has a colour of its own**, so the charts tell them apart: there are 24 colours, and a colour another category has (a hidden one too) can't be chosen. So a house has at most 24 categories, hidden ones included; to add a 25th, delete one first. A new category starts with the first free colour, and a deleted one that's brought back gets a free colour if another took its own.

| Category | Includes |
| --- | --- |
| Housing (דיור) | Mortgage or rent, city tax (ארנונה), building committee fee (ועד בית), home insurance |
| Bills (חשבונות) | Electricity, water, gas, internet, phones |
| Supermarket / Superpharm | Groceries, pharmacy |
| Food out (אוכל בחוץ) | Wolt, restaurants |
| Car (רכב) | Insurance, maintenance, fuel |
| Health (בריאות) | Private doctors, medicine, health insurance |
| Kids and education (ילדים וחינוך) | After-school classes, school payments, kindergarten, babysitter |
| Home maintenance (תחזוקת הבית) | Repairs, appliances |
| Clothes and shoes (ביגוד והנעלה) | |
| Leisure (פנאי) | Trips, holidays, activities |
| Subscriptions (מנויים) | Streaming, gym, apps |
| Gifts and events (מתנות ואירועים) | Weddings, birthdays, holiday gifts |
| Loans (הלוואות) | Loans other than the mortgage |
| Other (אחר) | |

## Stores

Each house keeps a list of stores (Shufersal, Rami Levy...). Stores are picked when finishing a shopping trip ([shopping.md](shopping.md)) and can be set on any expense.

## Budgets

An optional monthly budget per category. All adults get an alert at **80% and 100%** of a budget.

- **Alerts count real spending only.** Expected bills and estimates show on the budget's progress bar (hatched) but don't set off an alert until they become real expenses.
- **From this month on.** Setting, changing or removing a budget applies from the current month; earlier months keep the budget they had. Removing can be undone.
- **Hidden categories** keep their budget until it's removed.
- **Alerts** go once per category, threshold and month, only for the current month; the details are in [notifications.md](notifications.md#catalog).
- Budgets are optional and not part of setup.

## Dashboard

At the top of the money screen, in place of the month summary, with the month's expenses listed under it. One month at a time, with a month picker. Moving to another month (the picker, a trend column) keeps the expense list's category filter and what the month is compared with; "All" clears the filter.

**The expense list is in two cards:** "Other expenses" first, and "Recurring expenses" at the bottom: everything from a recurring bill, whether it's paid, expected or an estimate. A card with nothing in it isn't shown.

- **Income vs. expenses**, and what's left.
- **Spending by category** (pie chart).
- **Must vs. nice-to-have** share of spending: must in green, nice-to-have in red (also on a tag's page and in the year view).
- **Trend** over the 12 months ending with the picked month: income, expenses, what's left. Months before the house's first data are empty, not ₪0.
- **Budgets:** progress bar per category, largest share first, warning from 80% and "Over budget" above 100%, and the month's total against the sum of the budgets.
- **Stores:** spending per store and average spend per shopping trip (expenses not from a trip count in the spending, not the average).
- **Tags:** the total of each tag that isn't archived, across all months, opening the tag's page.
- **Upcoming large expenses**, such as "Car insurance, about ₪4,200, expected in March": every payment of a yearly or every-2-months bill in the next 3 months. Shown only on the current month.

- **Compared with:** each category's spending against the previous month, or the same month last year, in shekels and percent ("new" for a category with nothing in the other month).

Estimated amounts are drawn differently from real ones (for example hatched), so a month with estimates is easy to spot.

**A category over time:** each category has a page with its last 12 months as columns, the budget that applied each month as a line, and its total and monthly average. It opens from the category's budget bar and from the expense list's category filter.

**The year:** a calendar year at a glance, from the dashboard's "Year" link: income, expenses and what's left (saved) for the year, the twelve months side by side, must vs. nice-to-have, and each category's year total and monthly average.

## Export to Google Sheets

Any adult can copy the house's money into a spreadsheet in their own Google Drive (spec 011): to read it in a familiar sheet, share it, or keep a second copy.

- **Connect once:** Money → Settings → Export to Google Sheets → "Connect Google Drive". Google asks only to let Homi use the files it creates, never the adult's other files. The adult may connect a different Google account than the one they sign in with.
- **Export now** makes a new spreadsheet, "Homi – <house> – money", with an About tab, an Overview tab (one row per month) and one tab per month from the house's first month with money to the current month. Each "Export now" makes a new one; earlier ones stay in the Drive. Up to 10 years are exported: if the house's money starts earlier, which usually means a mistyped year, nothing is exported and the screen names the first month so the date can be corrected.
- **A month's tab:** each expense in a row, grouped by category in the house's order, with date, description, must or nice-to-have, paid, refunded, final cost, paid by, payment method, store, tags and status (real, expected or estimate); a total under each category with its budget, if any; then the income rows; then the month's totals. Numbers equal Homi's to the agora, refunds count in the expense's month, and amounts are real numbers, so formulas work. In the adult's language; right to left in Hebrew.
- **Keep it up to date:** the latest spreadsheet is refreshed every night after 03:00 house time. Homi replaces its own tabs each time (edits inside them are lost); tabs the adult adds are kept. A new "Export now" takes it over: from then on the new spreadsheet is refreshed, and the earlier one stays as it was. Each adult has their own copy; the others don't see it.
- **When it can't be updated:** a deleted spreadsheet or removed access stops the refresh and tells the adult once; when Google is only unavailable, Homi keeps trying and tells them after 3 nights in a row ([notifications.md](notifications.md#catalog)).
- **Stopping:** turning it off, disconnecting, leaving or being removed from the house stops the refresh and Homi forgets its access; the spreadsheets stay in the adult's Drive.
- Money only: tasks, events, shopping and documents aren't exported. Bringing old money in is the next section.

## Import from Google Sheets

Any adult can bring a past month from an old spreadsheet in their own Google Drive into the house's money (spec 015). Each month is imported by itself. Homi only reads the spreadsheet and never changes it.

1. **Choose the spreadsheet** on Google's own page, then the month and the tab. Homi doesn't guess the month, and only one that's over, in the last 10 years, can be chosen.
2. **Tables:** Homi finds the tables in the tab and suggests which hold expenses or income and what each column is. The adult confirms or corrects.
3. **Categories:** each old name goes to one of the house's categories, to a new one, or nowhere. Only an equal name is matched by itself. Then what each must or nice-to-have word means, which income lines to import and whose they are, and one payer for all the expenses.
4. **Rows to check:** rows Homi isn't sure about (an amount it can't read, below zero or in another currency; a day that isn't in the month, or a date such as 3/4 that could be another month's; an amount with nothing beside it; something that looks like it's already in Homi) each need a decision: import, correct or leave out. With none, the step is skipped.
5. **Preview:** the month's totals, every row that will be imported, and every one that won't, with the reason. Any row can still be corrected or left out. Import saves all of it, or nothing.

Imported expenses and income are ordinary ones, marked "Came from an import". They start no recurring bill or income and send no budget alerts.

**The next month is quicker:** "Import another month" goes on with the same spreadsheet. Tables with the same column titles and names matched before are filled in as last time, marked so, and can be changed. The month and the decisions about rows are never remembered. A name whose category was deleted, or whose member left, has to be matched again.

## Phase 2

- A "what actually left the account" view of each month.
- Remaining balance on loans and mortgage.
- "For whom" on expenses shown in the app.
- Receipt photos on expenses.
- Sub-categories.
- Item prices and real store price comparison.
