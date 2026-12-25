import type { Day, Month } from "@/lib/months";
import { localDayAndTime, type Time } from "@/lib/zoned-time";
import type {
  ExportCategory,
  ExportExpense,
  ExportIncome,
  ExportMonth,
  ExportPerson,
  MonthsForExport,
} from "@/modules/finance";
import type { Language } from "@/modules/identity";

/**
 * The spreadsheet's tabs and cells (spec 011, User Story 2; the layout is
 * contracts/sheet-layout.md). Pure: finance's months in, tabs of typed cells
 * out. Writing them in Google's own form is the client's work.
 *
 * Every total here is a number finance gave (`monthTotals`, SC-001). This
 * file adds up nothing, so the sheet can't disagree with Homi.
 */

/**
 * One cell, or null for an empty one. Its kind says what it is, so a text is
 * always written as text: "=1+1" typed as a description never becomes a formula.
 */
export type Cell =
  | { kind: "text"; text: string; bold?: true }
  /** Shekels, for example 12.5: shown as ₪12.50. */
  | { kind: "amount"; shekels: number; bold?: true }
  | { kind: "date"; day: Day }
  /** A moment as the house's clocks show it. */
  | { kind: "dateTime"; day: Day; time: Time }
  | null;

export type Tab = {
  /** The `homi-tab` marker a refresh finds the tab by (research R6). */
  marker: "about" | "overview" | `month:${Month}`;
  title: string;
  rows: Cell[][];
};

export type Workbook = {
  /** The spreadsheet's name in Drive. */
  name: string;
  rightToLeft: boolean;
  tabs: Tab[];
};

/** The spreadsheet's words in one language (sheet-labels.ts). */
export type SheetLabels = {
  name: (house: string) => string;
  month: (month: Month) => string;
  about: Record<
    | "title"
    | "madeByHomi"
    | "house"
    | "madeBy"
    | "lastUpdated"
    | "note"
    | "keepUpToDate"
    | "on"
    | "off",
    string
  >;
  overview: Record<"title" | "month" | "total", string>;
  columns: Record<
    | "date"
    | "description"
    | "mustOrNice"
    | "paid"
    | "refunded"
    | "finalCost"
    | "paidBy"
    | "paymentMethod"
    | "store"
    | "tags"
    | "status"
    | "member"
    | "amount",
    string
  >;
  category: (category: Pick<ExportCategory, "name" | "defaultKey">) => string;
  categoryTotal: (category: string) => string;
  budget: string;
  income: string;
  totalIncome: string;
  expenses: string;
  left: string;
  notYetReal: string;
  must: string;
  niceToHave: string;
  budgetAll: string;
  status: Record<ExportExpense["status"], string>;
  method: (method: NonNullable<ExportExpense["method"]>) => string;
  formerMember: (name: string) => string;
  deletedMember: string;
  household: string;
};

export type WorkbookSource = {
  house: { name: string; timeZone: string };
  /** The adult whose spreadsheet it is. */
  madeBy: string;
  updatedAt: Date;
  keepUpToDate: boolean;
  money: MonthsForExport;
};

const text = (value: string): Cell => ({ kind: "text", text: value });
const heading = (value: string): Cell => ({ kind: "text", text: value, bold: true });
const optionalText = (value: string | null): Cell => (value ? text(value) : null);
const amount = (agorot: number): Cell => ({ kind: "amount", shekels: toShekels(agorot) });
const totalAmount = (agorot: number): Cell => ({ ...amount(agorot), bold: true }) as Cell;

/**
 * Whole agorot as shekels. Dividing by 100 gives the number closest to the
 * two-place decimal, which is what "12.34" itself is read as; nothing is
 * added up in shekels, so no rounding error can grow.
 */
function toShekels(agorot: number): number {
  if (!Number.isSafeInteger(agorot)) throw new RangeError("An amount is whole agorot");
  return agorot / 100;
}

/** Everything one spreadsheet holds: About, Overview, then a tab per month. */
export function buildWorkbook(
  source: WorkbookSource,
  language: Language,
  labels: SheetLabels,
): Workbook {
  const { money } = source;
  return {
    name: labels.name(source.house.name),
    rightToLeft: language === "he",
    tabs: [
      { marker: "about", title: labels.about.title, rows: aboutRows(source, labels) },
      { marker: "overview", title: labels.overview.title, rows: overviewRows(money, labels) },
      ...money.months.map((month): Tab => ({
        marker: `month:${month.month}`,
        title: labels.month(month.month),
        rows: monthRows(month, money.categories, labels),
      })),
    ],
  };
}

function aboutRows(source: WorkbookSource, { about }: SheetLabels): Cell[][] {
  return [
    [heading(about.madeByHomi)],
    [text(about.house), text(source.house.name)],
    [text(about.madeBy), text(source.madeBy)],
    [
      text(about.lastUpdated),
      { kind: "dateTime", ...localDayAndTime(source.updatedAt, source.house.timeZone) },
    ],
    [text(about.note)],
    [text(about.keepUpToDate), text(source.keepUpToDate ? about.on : about.off)],
  ];
}

function overviewRows(money: MonthsForExport, labels: SheetLabels): Cell[][] {
  const { overall } = money;
  return [
    [labels.overview.month, labels.income, labels.expenses, labels.left, labels.notYetReal].map(
      heading,
    ),
    ...money.months.map(({ month, totals, notYetReal }) => [
      text(labels.month(month)),
      amount(totals.income),
      amount(totals.expenses),
      amount(totals.left),
      amount(notYetReal),
    ]),
    [
      heading(labels.overview.total),
      totalAmount(overall.income),
      totalAmount(overall.expenses),
      totalAmount(overall.left),
      totalAmount(overall.notYetReal),
    ],
  ];
}

function monthRows(
  month: ExportMonth,
  categories: readonly ExportCategory[],
  labels: SheetLabels,
): Cell[][] {
  return [
    ...expenseRows(month, categories, labels),
    [],
    ...incomeRows(month, labels),
    [],
    ...totalRows(month, labels),
  ];
}

/** The expenses, grouped by category in the house's order, each with its total. */
function expenseRows(
  month: ExportMonth,
  categories: readonly ExportCategory[],
  labels: SheetLabels,
): Cell[][] {
  const { columns } = labels;
  const totals = new Map(month.totals.categories.map((each) => [each.categoryId, each.total]));
  const rows: Cell[][] = [
    [
      columns.date,
      columns.description,
      columns.mustOrNice,
      columns.paid,
      columns.refunded,
      columns.finalCost,
      columns.paidBy,
      columns.paymentMethod,
      columns.store,
      columns.tags,
      columns.status,
    ].map(heading),
  ];
  for (const category of categories) {
    const expenses = month.expenses.filter((expense) => expense.categoryId === category.id);
    if (expenses.length === 0) continue;
    const name = labels.category(category);
    const budget = month.budgets[category.id];
    rows.push([heading(name)], ...expenses.map((expense) => expenseRow(expense, labels)), [
      heading(labels.categoryTotal(name)),
      null,
      null,
      null,
      null,
      // Finance leaves out a category whose expenses were refunded in full: zero.
      totalAmount(totals.get(category.id) ?? 0),
      ...(budget === undefined ? [] : [heading(labels.budget), totalAmount(budget)]),
    ]);
  }
  return rows;
}

function expenseRow(expense: ExportExpense, labels: SheetLabels): Cell[] {
  return [
    { kind: "date", day: expense.date },
    optionalText(expense.description),
    text(expense.isMust ? labels.must : labels.niceToHave),
    amount(expense.paid),
    expense.refunded === 0 ? null : amount(expense.refunded),
    amount(expense.final),
    text(person(expense.payer, labels)),
    expense.method === null ? null : text(labels.method(expense.method)),
    optionalText(expense.store),
    optionalText(expense.tags.join(", ")),
    text(labels.status[expense.status]),
  ];
}

function incomeRows(month: ExportMonth, labels: SheetLabels): Cell[][] {
  const { columns } = labels;
  const whose = (member: ExportIncome["member"]) =>
    member === "household" ? labels.household : person(member, labels);
  return [
    [heading(labels.income)],
    [columns.date, columns.description, columns.member, columns.amount].map(heading),
    ...month.income.map((entry): Cell[] => [
      { kind: "date", day: entry.date },
      optionalText(entry.description),
      text(whose(entry.member)),
      amount(entry.amount),
    ]),
    [heading(labels.totalIncome), null, null, totalAmount(month.totals.income)],
  ];
}

function totalRows({ totals, notYetReal, budgetTotal }: ExportMonth, labels: SheetLabels) {
  const rows: [string, number][] = [
    [labels.income, totals.income],
    [labels.expenses, totals.expenses],
    [labels.left, totals.left],
    [labels.notYetReal, notYetReal],
    [labels.must, totals.must],
    [labels.niceToHave, totals.niceToHave],
  ];
  if (budgetTotal !== null) rows.push([labels.budgetAll, budgetTotal]);
  return rows.map(([label, value]) => [heading(label), totalAmount(value)]);
}

function person(who: ExportPerson | null, labels: SheetLabels): string {
  if (who === null) return labels.deletedMember;
  return who.former ? labels.formerMember(who.name) : who.name;
}
