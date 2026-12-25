import { describe, expect, it } from "vitest";

import type { ExportExpense, ExportMonth, MonthsForExport } from "@/modules/finance";
import type { Language } from "@/modules/identity";

import { sheetLabels } from "../sheet-labels";
import { buildWorkbook, type Cell, type Tab, type WorkbookSource } from "./workbook";

/**
 * The spreadsheet's layout (spec 011, User Story 2;
 * specs/011-sheets-export/contracts/sheet-layout.md), in both languages.
 */

const HOUSING = "housing";
const SUPERMARKET = "supermarket";
const FOOD_OUT = "food_out";
const GARDEN = "garden";

const categories: MonthsForExport["categories"] = [
  { id: HOUSING, name: null, defaultKey: "housing", emoji: "🏠", color: 1, hidden: false },
  { id: SUPERMARKET, name: null, defaultKey: "supermarket", emoji: "🛒", color: 2, hidden: false },
  { id: FOOD_OUT, name: null, defaultKey: "food_out", emoji: "🍕", color: 3, hidden: false },
  // Hidden, and named by the house.
  { id: GARDEN, name: "Garden", defaultKey: null, emoji: "🌱", color: 4, hidden: true },
];

const expense = (over: Partial<ExportExpense>): ExportExpense => ({
  date: "2026-03-05",
  description: "Weekly shop",
  isMust: true,
  paid: 30000,
  refunded: 0,
  final: 30000,
  payer: { name: "Dana", former: false },
  method: "credit_card",
  store: "Corner shop",
  tags: [],
  status: "real",
  categoryId: SUPERMARKET,
  ...over,
});

const march: ExportMonth = {
  month: "2026-03",
  expenses: [
    expense({
      date: "2026-03-01",
      description: "Mortgage",
      paid: 420000,
      final: 420000,
      method: "bank_transfer",
      store: null,
      status: "expected",
      categoryId: HOUSING,
    }),
    expense({ tags: ["guests", "holiday"] }),
    expense({
      date: "2026-03-09",
      description: null,
      isMust: false,
      paid: 12050,
      refunded: 2050,
      final: 10000,
      method: null,
      store: null,
      payer: null,
      categoryId: GARDEN,
    }),
    expense({
      date: "2026-03-10",
      description: "Electricity",
      paid: 45000,
      final: 45000,
      store: null,
      status: "estimate",
      categoryId: HOUSING,
    }),
    expense({
      date: "2026-03-20",
      description: "=1+1",
      paid: 30,
      final: 30,
      payer: { name: "Noam", former: true },
    }),
  ],
  income: [
    {
      date: "2026-03-01",
      description: "Salary",
      member: { name: "Dana", former: false },
      amount: 1000000,
    },
    { date: "2026-03-15", description: null, member: "household", amount: 5000 },
  ],
  totals: {
    income: 1005000,
    expenses: 505030,
    left: 499970,
    expected: 420000,
    estimated: 45000,
    includesEstimates: true,
    categories: [
      { categoryId: HOUSING, total: 465000, notYetReal: 465000 },
      { categoryId: SUPERMARKET, total: 30030, notYetReal: 0 },
      { categoryId: GARDEN, total: 10000, notYetReal: 0 },
    ],
    must: 495030,
    niceToHave: 10000,
  },
  notYetReal: 465000,
  budgets: { [SUPERMARKET]: 60000, [FOOD_OUT]: 100000 },
  budgetTotal: 160000,
};

const empty = (month: string): ExportMonth => ({
  month,
  expenses: [],
  income: [],
  totals: {
    income: 0,
    expenses: 0,
    left: 0,
    expected: 0,
    estimated: 0,
    includesEstimates: false,
    categories: [],
    must: 0,
    niceToHave: 0,
  },
  notYetReal: 0,
  budgets: {},
  budgetTotal: null,
});

const source = (over: Partial<WorkbookSource> = {}): WorkbookSource => ({
  house: { name: "Our house", timeZone: "Asia/Jerusalem" },
  madeBy: "Dana",
  updatedAt: new Date("2026-04-02T22:30:00Z"),
  keepUpToDate: true,
  money: {
    firstMonth: "2026-03",
    categories,
    months: [march, empty("2026-04")],
    overall: { income: 1005000, expenses: 505030, left: 499970, notYetReal: 465000 },
  },
  ...over,
});

const build = (language: Language, over?: Partial<WorkbookSource>) =>
  buildWorkbook(source(over), language, sheetLabels(language));

/** A cell as a person reads it: its text, its number, its day (and time). */
function read(cell: Cell): string | number | null {
  if (cell === null) return null;
  switch (cell.kind) {
    case "text":
      return cell.text;
    case "amount":
      return cell.shekels;
    case "date":
      return cell.day;
    case "dateTime":
      return `${cell.day} ${cell.time}`;
  }
}
const readRows = (tab: Tab | undefined) => tab!.rows.map((row) => row.map(read));
const monthTab = (language: Language, month = "2026-03") =>
  build(language).tabs.find((tab) => tab.marker === `month:${month}`);
const rowWith = (rows: (string | number | null)[][], value: string) =>
  rows.find((row) => row.includes(value));

describe("the spreadsheet's layout", () => {
  it("011 AC-2.1 a month's tab lists expenses by category with totals, then income, then the month's totals", () => {
    expect(readRows(monthTab("en"))).toEqual([
      [
        "Date",
        "Description",
        "Must or nice-to-have",
        "Paid",
        "Refunded",
        "Final cost",
        "Paid by",
        "Payment method",
        "Store",
        "Tags",
        "Status",
      ],
      ["Housing"],
      [
        "2026-03-01",
        "Mortgage",
        "Must",
        4200,
        null,
        4200,
        "Dana",
        "Bank transfer",
        null,
        null,
        "Expected",
      ],
      [
        "2026-03-10",
        "Electricity",
        "Must",
        450,
        null,
        450,
        "Dana",
        "Credit card",
        null,
        null,
        "Estimate",
      ],
      ["Total Housing", null, null, null, null, 4650],
      ["Supermarket and pharmacy"],
      [
        "2026-03-05",
        "Weekly shop",
        "Must",
        300,
        null,
        300,
        "Dana",
        "Credit card",
        "Corner shop",
        "guests, holiday",
        "Real",
      ],
      [
        "2026-03-20",
        "=1+1",
        "Must",
        0.3,
        null,
        0.3,
        "Noam (former member)",
        "Credit card",
        "Corner shop",
        null,
        "Real",
      ],
      ["Total Supermarket and pharmacy", null, null, null, null, 300.3, "Budget", 600],
      ["Garden"],
      [
        "2026-03-09",
        null,
        "Nice-to-have",
        120.5,
        20.5,
        100,
        "Deleted member",
        null,
        null,
        null,
        "Real",
      ],
      ["Total Garden", null, null, null, null, 100],
      [],
      ["Income"],
      ["Date", "Description", "Member", "Amount"],
      ["2026-03-01", "Salary", "Dana", 10000],
      ["2026-03-15", null, "The household", 50],
      ["Total income", null, null, 10050],
      [],
      ["Income", 10050],
      ["Expenses", 5050.3],
      ["Left", 4999.7],
      ["Of which expected or estimated", 4650],
      ["Must", 4950.3],
      ["Nice-to-have", 100],
      ["Budget, all categories", 1600],
    ]);
  });

  it("011 AC-2.3 a row shows paid, refunded and final cost, and the total uses the final cost", () => {
    const rows = readRows(monthTab("en"));
    expect(rowWith(rows, "2026-03-09")!.slice(3, 6)).toEqual([120.5, 20.5, 100]);
    expect(rowWith(rows, "Total Garden")![5]).toBe(100);
    // Nothing refunded: an empty cell, not a zero.
    expect(rowWith(rows, "Weekly shop")![4]).toBeNull();
  });

  it("a category refunded in full still has its rows, with a total of zero", () => {
    const month: ExportMonth = {
      ...empty("2026-03"),
      expenses: [expense({ refunded: 30000, final: 0 })],
    };
    const { money } = source();
    const tab = build("en", { money: { ...money, months: [month] } }).tabs[2];
    expect(rowWith(readRows(tab), "Total Supermarket and pharmacy")![5]).toBe(0);
  });

  it.each([
    ["en", "Expected", "Estimate", "Of which expected or estimated"],
    ["he", "צפוי", "הערכה", "מזה צפוי או משוער"],
  ] as const)(
    "011 AC-2.4 (%s) unpaid bills say Expected and Estimate, and how much of the month they are",
    (language, expected, estimate, label) => {
      const rows = readRows(monthTab(language));
      expect(rowWith(rows, "Mortgage")!.at(-1)).toBe(expected);
      expect(rowWith(rows, "Electricity")!.at(-1)).toBe(estimate);
      expect(rowWith(rows, label)).toEqual([label, 4650]);
    },
  );

  it("011 AC-2.5 each month shows its share of a spread bill", () => {
    const share = (month: string, paid: number): ExportMonth => ({
      ...empty(month),
      expenses: [expense({ date: "2026-04-03", description: "Electricity", paid, final: paid })],
    });
    const { money } = source();
    const { tabs } = build("en", {
      money: { ...money, months: [share("2026-03", 20001), share("2026-04", 20000)] },
    });
    expect(rowWith(readRows(tabs[2]), "Electricity")!.slice(3, 6)).toEqual([200.01, null, 200.01]);
    expect(rowWith(readRows(tabs[3]), "Electricity")!.slice(3, 6)).toEqual([200, null, 200]);
  });

  it("011 AC-2.6 the budget is next to the category's total, only where there is one", () => {
    const rows = readRows(monthTab("en"));
    expect(rowWith(rows, "Total Supermarket and pharmacy")!.slice(5)).toEqual([
      300.3,
      "Budget",
      600,
    ]);
    expect(rowWith(rows, "Total Housing")!.slice(5)).toEqual([4650]);
    // A budget with nothing spent has no rows, but counts in the month's budget.
    expect(rowWith(rows, "Food out")).toBeUndefined();
    expect(rowWith(rows, "Budget, all categories")).toEqual(["Budget, all categories", 1600]);
  });

  it("011 AC-2.7 an empty month has a tab with zeros", () => {
    const rows = readRows(monthTab("en", "2026-04"));
    expect(rows.slice(1)).toEqual([
      [],
      ["Income"],
      ["Date", "Description", "Member", "Amount"],
      ["Total income", null, null, 0],
      [],
      ["Income", 0],
      ["Expenses", 0],
      ["Left", 0],
      ["Of which expected or estimated", 0],
      ["Must", 0],
      ["Nice-to-have", 0],
    ]);
  });

  it("011 AC-2.8 names, headings and direction follow the language; amounts are numbers and dates are dates", () => {
    const en = build("en");
    const he = build("he");
    expect([en.name, en.rightToLeft]).toEqual(["Homi – Our house – money", false]);
    expect([he.name, he.rightToLeft]).toEqual(["הומי – Our house – כספים", true]);
    expect(en.tabs.map((tab) => tab.title)).toEqual([
      "About",
      "Overview",
      "March 2026",
      "April 2026",
    ]);
    expect(he.tabs.map((tab) => tab.title)).toEqual(["אודות", "סקירה", "מרץ 2026", "אפריל 2026"]);
    // The markers don't follow the language: a refresh finds the tabs by them.
    const markers = ["about", "overview", "month:2026-03", "month:2026-04"];
    expect(en.tabs.map((tab) => tab.marker)).toEqual(markers);
    expect(he.tabs.map((tab) => tab.marker)).toEqual(markers);

    const rows = he.tabs[2]!.rows;
    expect(rows[0]!.map(read).slice(0, 3)).toEqual(["תאריך", "תיאור", "הכרחי או לא הכרחי"]);
    const mortgage = rows.find((row) => row.some((cell) => read(cell) === "Mortgage"))!;
    expect(mortgage[0]).toEqual({ kind: "date", day: "2026-03-01" });
    expect(mortgage[3]).toEqual({ kind: "amount", shekels: 4200 });
    // No English word of Homi's is left in the Hebrew one: only what the house typed.
    const typed = [
      "Mortgage",
      "Electricity",
      "Weekly shop",
      "Corner shop",
      "guests, holiday",
      "=1+1",
      "Dana",
      "Salary",
      "Garden",
      "Our house",
    ];
    const english = he.tabs
      .flatMap((tab) => tab.rows.flat())
      .flatMap((cell) => (cell?.kind === "text" && !/[א-ת]/.test(cell.text) ? [cell.text] : []));
    expect(english.filter((word) => !typed.includes(word))).toEqual([]);
  });

  it("011 AC-2.9 About comes first and Overview second, with one row per month", () => {
    const [about, overview] = build("en").tabs;
    expect(readRows(about)).toEqual([
      ["Made by Homi"],
      ["House", "Our house"],
      ["Made by", "Dana"],
      // 22:30 UTC is half past one the next day in the house.
      ["Last updated", "2026-04-03 01:30"],
      [
        "Homi replaces its own tabs each time it updates this spreadsheet. Changes you make in them are replaced; tabs you add yourself are kept.",
      ],
      ["Keep it up to date", "On"],
    ]);
    expect(readRows(overview)).toEqual([
      ["Month", "Income", "Expenses", "Left", "Of which expected or estimated"],
      ["March 2026", 10050, 5050.3, 4999.7, 4650],
      ["April 2026", 0, 0, 0, 0],
      ["Total", 10050, 5050.3, 4999.7, 4650],
    ]);
    const off = build("he", { keepUpToDate: false }).tabs[0];
    expect(readRows(off).at(-1)).toEqual(["לשמור מעודכן", "כבוי"]);
  });

  it("a description starting with = stays text", () => {
    const cells = monthTab("en")!.rows.flat();
    expect(cells).toContainEqual({ kind: "text", text: "=1+1" });
  });

  it("agorot become shekels exactly: 0.10 + 0.20 is 0.3", () => {
    const rows = readRows(monthTab("en"));
    // 30 agorot; adding 0.1 and 0.2 in shekels would give 0.30000000000000004.
    expect(rowWith(rows, "=1+1")![3]).toBe(0.3);
    for (const agorot of [1, 10, 20, 1999, 123456789, 999999999999]) {
      const month = { ...empty("2026-03"), expenses: [expense({ paid: agorot, final: agorot })] };
      const { tabs } = build("en", { money: { ...source().money, months: [month] } });
      const shekels = rowWith(readRows(tabs[2]), "Weekly shop")![3] as number;
      expect(shekels.toFixed(2)).toBe(
        `${Math.floor(agorot / 100)}.${String(agorot % 100).padStart(2, "0")}`,
      );
    }
  });

  it("refuses an amount that isn't whole agorot", () => {
    const month = { ...empty("2026-03"), expenses: [expense({ paid: 0.5 })] };
    expect(() => build("en", { money: { ...source().money, months: [month] } })).toThrow(
      RangeError,
    );
  });

  it("the headings and totals are bold, the rows aren't", () => {
    const rows = monthTab("en")!.rows;
    const bold = (row: Cell[]) => row.some((cell) => cell !== null && "bold" in cell);
    expect(rows.filter(bold).map((row) => read(row[0]!))).toEqual([
      "Date",
      "Housing",
      "Total Housing",
      "Supermarket and pharmacy",
      "Total Supermarket and pharmacy",
      "Garden",
      "Total Garden",
      "Income",
      "Date",
      "Total income",
      "Income",
      "Expenses",
      "Left",
      "Of which expected or estimated",
      "Must",
      "Nice-to-have",
      "Budget, all categories",
    ]);
  });
});
