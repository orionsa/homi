import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import { addMonths, firstDayOf, monthsBetween, todayIn, type Day, type Month } from "@/lib/months";
import { getMemberLabels, type MemberLabel } from "@/modules/identity";

import { budgetFor, type BudgetRow } from "../arithmetic/budgetMonth";
import type { MonthSummary } from "../arithmetic/summarizeMonth";
import { requireAdult } from "../current";
import { monthSchema, type DefaultCategoryKey, type PaymentMethodInput } from "../schemas";
import { billPartsIn, loadBills } from "./loadBills";
import { firstMonthOf, monthTotals } from "./monthTotals";

/** Who paid or received: a former member keeps their name, marked. */
export type ExportPerson = { name: string; former: boolean };

/** A category as the export names it: the house's own name, or a default one's key. */
export type ExportCategory = {
  id: string;
  name: string | null;
  defaultKey: DefaultCategoryKey | null;
  emoji: string;
  color: number;
  hidden: boolean;
};

/** One row of a month: a real expense's part in it, or an unpaid bill's. In agorot. */
export type ExportExpense = {
  date: Day;
  /** What was typed, or the bill's name; null when nothing was. */
  description: string | null;
  isMust: boolean;
  /** Its part in this month, before refunds (AC-2.5). */
  paid: number;
  /** Its share of the refunds in this month; always 0 for an unpaid bill. */
  refunded: number;
  /** Paid minus refunded: what the totals count (AC-2.3). */
  final: number;
  /** Null when the person's account was erased. */
  payer: ExportPerson | null;
  method: PaymentMethodInput | null;
  store: string | null;
  /** The tags' names, in alphabetical order. */
  tags: string[];
  status: "real" | "expected" | "estimate";
  categoryId: string;
};

export type ExportIncome = {
  date: Day;
  /** The recurring income's name, or what was typed; null when nothing was. */
  description: string | null;
  /** Whose: a member, `"household"`, or null when the person's account was erased. */
  member: ExportPerson | "household" | null;
  amount: number;
};

export type ExportMonth = {
  month: Month;
  /** By date, oldest first; on the same day, real expenses before unpaid bills. */
  expenses: ExportExpense[];
  /** By date, oldest first. */
  income: ExportIncome[];
  /** The month's numbers, exactly as the dashboard shows them (decision #89). */
  totals: MonthSummary;
  /** The part of the expenses that is still expected or estimated. */
  notYetReal: number;
  /** Each category's budget that month, for those that have one. */
  budgets: Record<string, number>;
  /** Those budgets together; null when there are none. */
  budgetTotal: number | null;
};

export type MonthsForExport = {
  /** The house's first month with an expense or income; null when it has none. */
  firstMonth: Month | null;
  /** In the house's order, hidden ones included. */
  categories: ExportCategory[];
  /** Without gaps, oldest first; a month with no money has zero totals (AC-2.7). */
  months: ExportMonth[];
  /** All the months above together, for the overview's last row. */
  overall: { income: number; expenses: number; left: number; notYetReal: number };
};

const rangeSchema = z.object({ from: monthSchema.optional(), to: monthSchema });

/**
 * Every month of the house's money, for the export (spec 011, research R7;
 * contracts/google-module.md): from `from` (never before the house's first
 * month, which is also the default) to `to`, both included.
 *
 * - **The totals** come from `monthTotals`, the dashboard's own function, so
 *   they equal Homi's to the agora. What's added up here is only those
 *   numbers together: expected with estimated, a month's budgets, and the
 *   months overall. Whoever writes the export adds up nothing.
 * - **The rows** are what those totals count: each expense's part in the
 *   month with its share of refunds, and each unpaid bill's part. Deleted
 *   expenses and income are left out of both.
 * - One query per kind of row, for all the months at once, so three years
 *   cost as many queries as one month.
 *
 * For an adult of the house, under their own row-level security.
 */
export async function getMonthsForExport(
  tx: Transaction,
  range: { from?: Month; to: Month },
): Promise<MonthsForExport> {
  const { house } = await requireAdult(tx);
  const { from, to } = rangeSchema.parse(range);

  const firstMonth = await firstMonthOf(tx, house.id);
  const months = firstMonth === null ? [] : monthsFrom(laterOf(firstMonth, from), to);

  const totals = await monthTotals(tx, house, months);
  const firstDays = months.map(firstDayOf);

  const expenses =
    months.length === 0
      ? []
      : await tx
          .selectFrom("finance.expense_months as em")
          .innerJoin("finance.expenses as e", "e.id", "em.expense_id")
          .leftJoin("finance.stores as s", "s.id", "e.store_id")
          .select([
            "e.id",
            sql<string>`to_char(em.month, 'YYYY-MM')`.as("month"),
            sql<string>`e.paid_on::text`.as("paid_on"),
            "e.description",
            "e.is_must",
            "em.amount",
            "em.refunded",
            "e.paid_by",
            "e.payment_method",
            "s.name as store",
            "e.category_id",
          ])
          .where("em.house_id", "=", house.id)
          .where(sql<boolean>`em.month = any(${firstDays}::date[])`)
          .where("em.deleted_at", "is", null)
          .where("e.deleted_at", "is", null)
          .orderBy("e.paid_on")
          .orderBy("e.created_at")
          .orderBy("e.id")
          .execute();

  const tags =
    expenses.length === 0
      ? []
      : await tx
          .selectFrom("finance.expense_tags as x")
          .innerJoin("finance.tags as t", "t.id", "x.tag_id")
          .innerJoin("finance.expense_months as em", "em.expense_id", "x.expense_id")
          .select(["x.expense_id", "t.name"])
          .distinct()
          .where("x.house_id", "=", house.id)
          .where(sql<boolean>`em.month = any(${firstDays}::date[])`)
          .where("em.deleted_at", "is", null)
          .where("x.deleted_at", "is", null)
          .where("t.deleted_at", "is", null)
          .orderBy("t.name")
          .execute();

  const income =
    months.length === 0
      ? []
      : await tx
          .selectFrom("finance.income_entries as e")
          .leftJoin("finance.incomes as i", "i.id", "e.income_id")
          .select([
            sql<string>`to_char(e.month, 'YYYY-MM')`.as("month"),
            sql<string>`e.received_on::text`.as("received_on"),
            "i.name as income_name",
            "e.description",
            "e.member_id",
            "e.amount",
          ])
          .where("e.house_id", "=", house.id)
          .where(sql<boolean>`e.month = any(${firstDays}::date[])`)
          .where("e.deleted_at", "is", null)
          .orderBy("e.received_on")
          .orderBy("e.created_at")
          .orderBy("e.id")
          .execute();

  const budgets = await tx
    .selectFrom("finance.budgets as b")
    .innerJoin("finance.categories as c", "c.id", "b.category_id")
    .select([
      "b.category_id",
      sql<string>`to_char(b.starts_on, 'YYYY-MM')`.as("starts_on"),
      "b.amount",
    ])
    .where("b.house_id", "=", house.id)
    .where("b.deleted_at", "is", null)
    .where("c.deleted_at", "is", null)
    .execute();

  const categories = await tx
    .selectFrom("finance.categories")
    .select(["id", "name", "default_key", "emoji", "color", "hidden", "deleted_at"])
    .where("house_id", "=", house.id)
    .orderBy("sort_order")
    .orderBy("id")
    .execute();

  // Unpaid bills' parts, by the same rule and the same "today" as the totals.
  const bills = await loadBills(tx, house.id);
  const today = todayIn(house.timeZone);
  const billParts = new Map(months.map((month) => [month, billPartsIn(bills, month, today)]));

  const labels = await getMemberLabels(tx, [
    ...expenses.map((row) => row.paid_by),
    ...income.flatMap((row) => (row.member_id ? [row.member_id] : [])),
    ...[...billParts.values()].flat().map((part) => part.payerId),
  ]);

  const tagsOf = new Map<string, string[]>();
  for (const tag of tags) {
    tagsOf.set(tag.expense_id, [...(tagsOf.get(tag.expense_id) ?? []), tag.name]);
  }
  const expensesOf = groupByMonth(expenses, (row): ExportExpense => {
    const paid = toAgorot(row.amount);
    const refunded = toAgorot(row.refunded);
    return {
      date: row.paid_on,
      description: row.description,
      isMust: row.is_must,
      paid,
      refunded,
      final: paid - refunded,
      payer: personFrom(labels.get(row.paid_by)),
      method: row.payment_method as PaymentMethodInput | null,
      store: row.store,
      tags: tagsOf.get(row.id) ?? [],
      status: "real",
      categoryId: row.category_id,
    };
  });
  const incomeOf = groupByMonth(income, (row): ExportIncome => ({
    date: row.received_on,
    description: row.income_name ?? row.description,
    member: row.member_id === null ? "household" : personFrom(labels.get(row.member_id)),
    amount: toAgorot(row.amount),
  }));
  const budgetsOf = new Map<string, BudgetRow[]>();
  for (const row of budgets) {
    const list = budgetsOf.get(row.category_id) ?? [];
    list.push({
      startsOn: row.starts_on,
      amount: row.amount === null ? null : toAgorot(row.amount),
    });
    budgetsOf.set(row.category_id, list);
  }

  const result = months.map((month): ExportMonth => {
    const unpaid = billParts.get(month)!.map((part): ExportExpense => ({
      date: part.dueOn,
      description: part.name,
      isMust: part.isMust,
      paid: part.amount,
      refunded: 0,
      final: part.amount,
      payer: personFrom(labels.get(part.payerId)),
      method: part.paymentMethod,
      store: null,
      tags: [],
      status: part.kind,
      categoryId: part.categoryId,
    }));
    const monthBudgets: Record<string, number> = {};
    for (const [categoryId, rows] of budgetsOf) {
      const amount = budgetFor(rows, month);
      if (amount !== null) monthBudgets[categoryId] = amount;
    }
    // Never null: every month here is the house's first month or later.
    const summary = totals.get(month)!;
    const budgetAmounts = Object.values(monthBudgets);
    return {
      month,
      // The sort is stable: the database's order stays within a day, and real
      // expenses come before that day's unpaid bills.
      expenses: [...(expensesOf.get(month) ?? []), ...unpaid].sort((a, b) =>
        a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
      ),
      income: incomeOf.get(month) ?? [],
      totals: summary,
      notYetReal: summary.expected + summary.estimated,
      budgets: monthBudgets,
      budgetTotal: budgetAmounts.length === 0 ? null : sum(budgetAmounts),
    };
  });

  // Every live category, and a deleted one only if a row still names it.
  const named = new Set(result.flatMap((month) => month.expenses.map((row) => row.categoryId)));
  return {
    firstMonth,
    categories: categories
      .filter((row) => row.deleted_at === null || named.has(row.id))
      .map((row) => ({
        id: row.id,
        name: row.name,
        defaultKey: row.default_key as DefaultCategoryKey | null,
        emoji: row.emoji,
        color: row.color,
        hidden: row.hidden,
      })),
    months: result,
    overall: {
      income: sum(result.map((month) => month.totals.income)),
      expenses: sum(result.map((month) => month.totals.expenses)),
      left: sum(result.map((month) => month.totals.left)),
      notYetReal: sum(result.map((month) => month.notYetReal)),
    },
  };
}

function sum(amounts: readonly number[]): number {
  return amounts.reduce((total, amount) => total + amount, 0);
}

function laterOf(a: Month, b: Month | undefined): Month {
  return b !== undefined && b > a ? b : a;
}

/** Every month from `from` to `to`, both included; none when `from` is later. */
function monthsFrom(from: Month, to: Month): Month[] {
  const count = Math.max(0, monthsBetween(from, to) + 1);
  return Array.from({ length: count }, (_, index) => addMonths(from, index));
}

function personFrom(label: MemberLabel | undefined): ExportPerson | null {
  return label ? { name: label.name, former: label.former } : null;
}

function groupByMonth<Row extends { month: Month }, Item>(
  rows: readonly Row[],
  toItem: (row: Row) => Item,
): Map<Month, Item[]> {
  const byMonth = new Map<Month, Item[]>();
  for (const row of rows) {
    const items = byMonth.get(row.month);
    if (items) items.push(toItem(row));
    else byMonth.set(row.month, [toItem(row)]);
  }
  return byMonth;
}
