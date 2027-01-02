/**
 * Made-up old spreadsheets for the import's tests (spec 015, research R10).
 * Nobody's real sheet, not even its amounts: the repository is public.
 *
 * Each is a tab as Homi reads it from Google (src/lib/sheet-import/types.ts);
 * the fake Google turns it back into Google's own form. Plain TypeScript that
 * Node 24 runs directly (no build step).
 */
import type { SheetCell, SheetTab } from "../../src/lib/sheet-import/types.ts";

/** Something typed in a cell: text, a plain number, or a cell made below. */
export type Typed = string | number | SheetCell | null;

/** An amount shown in shekels, rounded as sheets often are; the real value stays behind it. */
export const shekels = (number: number): SheetCell => ({
  text: `₪${Math.round(number).toLocaleString("en-US")}`,
  number,
  kind: "number",
});
/** A real date: "2026-01-14", shown the Israeli way. */
export function date(day: string): SheetCell {
  const [year, month, dayOfMonth] = day.split("-");
  const number = Date.parse(`${day}T00:00:00Z`) / 86_400_000 + 25_569;
  return { text: `${dayOfMonth}/${month}/${year}`, number, kind: "date" };
}
export const ERROR: SheetCell = { text: "#REF!", kind: "error" };

/** A tab from what was typed in it. */
export function tabOf(
  rows: readonly (readonly Typed[])[],
  merges: SheetTab["merges"] = [],
): SheetTab {
  return {
    rows: rows.map((row) =>
      row.map((typed): SheetCell | null => {
        if (typed === null || typed === "") return null;
        if (typeof typed === "string") return { text: typed, kind: "text" };
        if (typeof typed === "number")
          return { text: String(typed), number: typed, kind: "number" };
        return typed;
      }),
    ),
    merges,
  };
}

const NEEDED = "הכרחי";

/**
 * January 2026: fixed expenses (A–D, areas merged), day-to-day expenses (F–J)
 * and a summary (L–M). The first two have their own totals at the top, the
 * second without a label. Two rows of the second hold only an unused drop-down.
 * Expenses: ₪2,380.33 and ₪787.50. Salaries: ₪9,000 and ₪8,000.
 */
export const FIRST_MONTH: SheetTab = tabOf(
  [
    [
      "תחום",
      "סעיף",
      "נחיצות",
      "סכום",
      null,
      "תאריך",
      "קטגוריה",
      "פירוט",
      "נחיצות",
      "סכום",
      null,
      "סיכום",
      "סכום",
    ],
    [
      'סה"כ',
      null,
      null,
      shekels(2380.33),
      null,
      null,
      null,
      null,
      null,
      shekels(787.5),
      null,
      "משכורת דנה",
      shekels(9000),
    ],
    [
      "דיור",
      "שכירות",
      NEEDED,
      shekels(2000),
      null,
      3,
      "סופר/פארם",
      "קניות לשבת",
      NEEDED,
      310.5,
      null,
      "משכורת עומר",
      shekels(8000),
    ],
    [
      null,
      "ועד בית",
      NEEDED,
      shekels(150),
      null,
      5,
      "דלק/רכב",
      "תדלוק",
      NEEDED,
      220,
      null,
      "סה״כ הכנסות",
      shekels(17000),
    ],
    [
      null,
      "מים (ממוצע)",
      NEEDED,
      shekels(80.33),
      null,
      14,
      "אוכל בחוץ",
      "פיצה",
      "לא הכרחי",
      95,
      null,
      "יתרה",
      shekels(13832.17),
    ],
    ["תקשורת", "אינטרנט", NEEDED, shekels(100), null, 14, " סופר/פארם  ", "חלב ולחם", null, 42],
    [null, "טלוויזיה", "מותרות", shekels(50), null, 28, null, "מתנה לגננת", "לא הכרחי", 120],
    [null, null, null, null, null, null, null, null, NEEDED],
    [null, null, null, null, null, null, null, null, NEEDED],
  ],
  [
    { top: 2, bottom: 5, left: 0, right: 1 },
    { top: 5, bottom: 7, left: 0, right: 1 },
  ],
);

/** February 2026: the same tables and titles, and one category name that's new ("חיות מחמד"). */
export const SECOND_MONTH: SheetTab = tabOf(
  [
    [
      "תחום",
      "סעיף",
      "נחיצות",
      "סכום",
      null,
      "תאריך",
      "קטגוריה",
      "פירוט",
      "נחיצות",
      "סכום",
      null,
      "סיכום",
      "סכום",
    ],
    [
      'סה"כ',
      null,
      null,
      shekels(2330),
      null,
      null,
      null,
      null,
      null,
      shekels(500),
      null,
      "משכורת דנה",
      shekels(9100),
    ],
    [
      "דיור",
      "שכירות",
      NEEDED,
      shekels(2000),
      null,
      2,
      "סופר/פארם",
      "קניות לשבת",
      NEEDED,
      300,
      null,
      "משכורת עומר",
      shekels(8000),
    ],
    [
      null,
      "ועד בית",
      NEEDED,
      shekels(150),
      null,
      9,
      "חיות מחמד",
      "אוכל לכלב",
      NEEDED,
      200,
      null,
      "סה״כ הכנסות",
      shekels(17100),
    ],
    [
      null,
      "מים (ממוצע)",
      NEEDED,
      shekels(80),
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      "יתרה",
      shekels(14270),
    ],
    ["תקשורת", "אינטרנט", NEEDED, shekels(100)],
  ],
  [{ top: 2, bottom: 5, left: 0, right: 1 }],
);

/** A description over the 200 characters Homi keeps. */
export const LONG_TEXT = "Curtains for the whole house ".repeat(9).trim();

/**
 * One table in English with every kind of row that's unsure or left out, for
 * April 2026 (30 days). The sheet's row number is the line's place here,
 * counting the titles as 1.
 */
export const PROBLEMS: SheetTab = tabOf([
  ["Date", "Category", "Details", "Needed", "Amount"],
  ["Total", null, null, null, 2000],
  [3, "Groceries", "Typed as text", "Must", "₪1,250.50"],
  [4, "Groceries", "Unreadable amount", "Must", "about 50"],
  [5, "Groceries", "Money back", "Must", -20],
  [6, "Groceries", "Paid abroad", "Must", { text: "$30.00", number: 30, kind: "number" }],
  [31, "Groceries", "No such day", "Must", 61],
  [date("2026-05-20"), "Groceries", "In May", "Must", 62],
  [null, null, null, null, 77],
  [8, "Groceries", "Never paid", "Must", null],
  [9, "Groceries", "Free", "Must", 0],
  [10, "Groceries", "Broken sum", "Must", ERROR],
  [11, "Home", LONG_TEXT, "Luxury", 400],
  [12, "Groceries", "Already in Homi", "Must", 45],
  [13, "Old loan", "Not for Homi", "Must", 10],
  // Google read 03/04 as 4 March; in April it's the 3rd.
  [date("2026-03-04"), "Groceries", "Read both ways", "Must", 64],
]);
