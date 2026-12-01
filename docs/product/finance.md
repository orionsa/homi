# Finance

Finance replaces the monthly Google Sheet: every expense and income takes seconds to enter, and the monthly picture is complete even before bills arrive. A month is a calendar month. Currency is ILS. Shared rules are in the [overview](00-overview.md#rules-shared-by-every-domain).

## Change log

- 2026-11-30: Created from the agreed product plan.

## Expenses

**Quick add takes under 5 seconds:** amount, category, must or nice-to-have, save. Everything else has a default or is optional.

| Field | Required | Default or note |
| --- | --- | --- |
| Amount (₪) | Yes | |
| Category | Yes | |
| Must or nice-to-have | Yes | Must |
| Date | Yes | Today |
| Paid by | Yes | Me |
| Payment method | No | Credit card, cash, bank transfer, other *(default assumed; confirm or change)* |
| Description | No | Free text |
| Store | No | Filled in automatically from shopping trips |
| For whom | No | Saved in phase 1, shown in the app in phase 2 |
| Came from | Automatic | Manual, shopping trip, task or recurring bill, with a link back |

## Recurring expenses

Mortgage, rent, city tax, bills, insurance and loans are set up once.

- **Fields:** name, amount, category, must (default yes), payer, payment method, start date, optional end date (for loans).
- **How often:** monthly, every 2 months, or yearly.
- **Fixed or variable amount.** Fixed amounts (mortgage) are added every period automatically. Variable amounts (electricity) show an **estimate** based on the last bill until the real bill is entered.
- **How it's counted (set per bill):**
    - **In the month paid** (default for yearly bills): car insurance shows as one expense in March.
    - **Spread over the months it covers** (default for every-2-months bills): electricity is split across the months it covers.
- **Entering the real bill:** enter the amount and which months it covers; it replaces the estimates. Example: the estimate was ₪420 for each of January and February. The bill paid in March is ₪900, so January and February each become ₪450.
- **Changes** ask "just this one" or "from now on."
- **Loans and mortgage** are recurring expenses with an end date. Remaining balance comes in phase 2.
- Estimates are always marked as estimates, in lists and on the dashboard.

## Income

- **Recurring income:** each adult's monthly contribution to the household, plus regular household income such as child allowance (קצבת ילדים). Added every month automatically; can be changed for "just this month" or "from now on."
- **One-off income:** bonuses, gifts, refunds. Each has an amount, date, member and description.

## Categories

One level in phase 1; sub-categories in phase 2. Each house starts with this list and can add, rename, hide and reorder categories. A category in use can't be deleted until its expenses are moved to another one.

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

## Dashboard

One screen per month, with a month picker:

- **Income vs. expenses**, and what's left.
- **Spending by category** (pie chart).
- **Must vs. nice-to-have** share of spending.
- **Trend** over the last 12 months: income, expenses, what's left.
- **Budgets:** progress bar per category.
- **Stores:** spending per store and average spend per trip.
- **Upcoming large expenses**, such as "Car insurance, about ₪4,200, expected in March."

Estimated amounts are drawn differently from real ones (for example hatched), so a month with estimates is easy to spot.

## Phase 2

- A "what actually left the account" view of each month.
- Remaining balance on loans and mortgage.
- "For whom" on expenses shown in the app.
- Receipt photos on expenses.
- Sub-categories.
- Item prices and real store price comparison.
