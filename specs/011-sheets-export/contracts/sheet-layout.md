# Contract: the spreadsheet's layout

What every exported spreadsheet holds (spec, User Story 2; research R6). Tests check the cells the fake Google receives against this contract and against Homi's month totals (SC-001).

## The spreadsheet

- **Name:** "Homi – <house name> – money" in English; "הומי – <house name> – כספים" in Hebrew (AC-1.4).
- **Direction:** right to left in Hebrew, left to right in English (AC-2.8).
- **Language:** the adult's language when it was made. Refreshes keep it.
- **Tabs, in order:** About, Overview, then one tab per month, oldest first and the current month last (AC-1.4, AC-2.7, AC-2.9).
- **Every tab Homi writes** carries the developer-metadata key `homi-tab`, with the value `about`, `overview` or `month:<YYYY-MM>`. Tabs without it are the adult's own and are never touched (AC-3.4).

## About

| Row | Holds |
| --- | --- |
| 1 | "Made by Homi" |
| 2 | House \| <house name> |
| 3 | Made by \| <adult's name> |
| 4 | Last updated \| <date and time, house time zone> |
| 5 | "Homi replaces its own tabs each time it updates this spreadsheet. Changes you make in them are replaced; tabs you add yourself are kept." |
| 6 | Keep it up to date \| "On" or "Off", as of the last update |

A row with a label and a value (`|`) uses two columns, so the date is a real date.

## Overview

A header row, then one row per month, oldest first, then a total row.

| Month | Income | Expenses | Left | Of which expected or estimated |
| --- | --- | --- | --- | --- |

## A month

The tab's name is the month in the adult's language ("March 2026", "מרץ 2026"). From the top:

The column headers come first, then the three parts below with an empty row between them.

**1. Expenses, grouped by category** in the house's category order. Only categories with something in the month are listed (spec, edge cases). For each category:
- a heading row with the category's name;
- one row per expense and per unpaid bill's part in the month, by date, oldest first;
- a total row: "Total <category>", the sum of its final costs, under Final cost, and, when it has a budget that month, "Budget" and the amount in the next two columns (AC-2.6).

Expense columns:

| Date | Description | Must or nice-to-have | Paid | Refunded | Final cost | Paid by | Payment method | Store | Tags | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |

- **Paid:** the expense's part in this month (a spread expense shows its part, AC-2.5).
- **Refunded:** its share of refunds in this month; empty when none (AC-2.3).
- **Final cost:** paid minus refunded. Totals use it.
- **Paid by:** the member's name; "<name> (former member)" or "Deleted member", as Homi shows it.
- **Tags:** the tags' names, separated by commas.
- **Status:** "Real", "Expected" or "Estimate" (AC-2.4). An unpaid bill's part has an empty Refunded.

**2. Income:** a heading row "Income", one row per income entry by date, then "Total income".

| Date | Description | Member | Amount |
| --- | --- | --- | --- |

**3. The month's totals:**

| Row | Value |
| --- | --- |
| Income | the month's income |
| Expenses | the month's expenses (final costs, expected and estimates included, as Homi counts them) |
| Left | income − expenses |
| Of which expected or estimated | the part of expenses not yet real (AC-2.4) |
| Must | must expenses |
| Nice-to-have | nice-to-have expenses |
| Budget, all categories | the sum of the month's budgets, when any |

## Values

- **Amounts:** numbers in shekels, formatted `₪#,##0.00` (AC-2.8). Zero shows as ₪0.00.
- **Dates:** date values, formatted day/month/year.
- **Text:** written as text values, never as formulas, so a description starting with `=` stays text.
- **Every number equals Homi's** to the agora (AC-2.2, SC-001): the totals come from finance's `monthTotals` (research R7). The sheet doesn't recompute them: the overview's total row, a month's "expected or estimated" and its whole budget also come from finance's read, already added up.
