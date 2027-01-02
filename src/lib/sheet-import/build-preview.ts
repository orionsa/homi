import type { Month } from "@/lib/months";

import { readRows, type ImportTable, type ReadRow } from "./read-rows";
import { cut, nameKey } from "./text";
import {
  applyDecision,
  canDecide,
  markRepeats,
  MAX_DESCRIPTION,
  type CategoryTarget,
  type Decision,
  type ImportRepeats,
  type ImportRow,
  type OutReason,
  type UnsureReason,
} from "./unsure";

/**
 * From the sheet's rows and the adult's answers to what will be imported and
 * what won't, with reasons (spec 015, AC-3.1 to AC-3.8). Pure.
 *
 * Every row ends up in exactly one list (SC-003), and a row Homi isn't sure
 * about never reaches the import without a decision (AC-3.10).
 */

/** What the adult matched. The keys are `nameKey`s, so they can be any text. */
export type Matches = {
  categories: ReadonlyMap<string, CategoryTarget | "skip">;
  /** Whether each must or nice-to-have value means must. */
  must: ReadonlyMap<string, boolean>;
  /** The ticked income lines, each with whose it is (null: the household's). */
  incomes: ReadonlyMap<string, { memberId: string | null }>;
};

const UNSURE_AMOUNT = {
  unreadable: "unreadable-amount",
  negative: "negative",
  currency: "currency",
} as const;

/** The rows as the matches make them, before any decision. */
export function matchRows(rows: readonly ReadRow[], matches: Matches): ImportRow[] {
  return rows.map((row): ImportRow => {
    const category = row.kind === "expense" ? matches.categories.get(row.nameKey) : undefined;
    const income = row.kind === "income" ? matches.incomes.get(row.nameKey) : undefined;
    const isMust = row.must === "" ? true : matches.must.get(nameKey(row.must));
    const out = outOf(row, category, income !== undefined);

    const reasons: UnsureReason[] = [];
    const { amount, day } = row;
    if (!amount.ok && amount.why !== "none" && amount.why !== "zero") {
      reasons.push(UNSURE_AMOUNT[amount.why]);
    }
    if (!day.ok) reasons.push(day.why === "impossible" ? "impossible-day" : "other-month");
    if (row.lone) reasons.push("lone");

    return {
      key: row.key,
      table: row.table,
      number: row.number,
      kind: row.kind,
      says: row.says,
      amount: amount.ok ? amount.agorot : null,
      // Only the day of a date in another month could be used, if the adult says so.
      day: day.ok ? day.day : day.why === "other-month" ? day.day : null,
      category: category === undefined || category === "skip" ? null : category,
      isMust: isMust ?? true,
      memberId: income?.memberId ?? null,
      description: cut(row.description, MAX_DESCRIPTION),
      shortened: row.description.length > MAX_DESCRIPTION,
      reasons: out === null ? reasons : [],
      out,
      unanswered:
        out === null && row.kind === "expense" && (category === undefined || isMust === undefined),
    };
  });
}

function outOf(
  row: ReadRow,
  category: CategoryTarget | "skip" | undefined,
  ticked: boolean,
): OutReason | null {
  if (row.kind === "income") {
    // A ticked line is the adult's own word that it's income, "Total" or not.
    if (row.notMoney === "total") {
      if (!ticked) return "total";
      return row.amount.ok || (row.amount.why !== "none" && row.amount.why !== "zero")
        ? null
        : row.amount.why === "zero"
          ? "zero"
          : "no-amount";
    }
    return row.notMoney ?? (ticked ? null : "not-ticked");
  }
  return row.notMoney ?? (category === "skip" ? "name-skipped" : null);
}

export type SheetTotal = {
  /** The table's place in the list. */
  table: number;
  /** The sheet's own total, and what its rows add up to. */
  sheet: number;
  rows: number;
  differs: boolean;
};

/** Each expenses table's own total beside its rows, where it has one (AC-3.8). */
export function sheetTotals(rows: readonly ReadRow[]): SheetTotal[] {
  const tables = [...new Set(rows.map((row) => row.table))];
  return tables.flatMap((table) => {
    const own = rows.filter((row) => row.table === table && row.kind === "expense");
    const total = own.find((row) => row.notMoney === "total" && row.amount.ok)?.amount;
    if (!total?.ok) return [];
    const counted = own.filter((row) => row.notMoney !== "total");
    const sum = counted.reduce(
      (so, { amount }) => so + (amount.ok || amount.why === "negative" ? amount.agorot : 0),
      0,
    );
    // Each row can be rounded by up to half an agora, and so can the total.
    const rounding = Math.ceil((counted.length + 1) / 2);
    return [
      { table, sheet: total.agorot, rows: sum, differs: Math.abs(total.agorot - sum) > rounding },
    ];
  });
}

export type ImportPreview = {
  expenses: ImportRow[];
  incomes: ImportRow[];
  leftOut: ImportRow[];
  /** Still waiting for an answer or a decision. Import is possible only when it's empty. */
  undecided: ImportRow[];
  /** In agorot. */
  totals: { expenses: number; incomes: number; left: number };
  sheetTotals: SheetTotal[];
  /** How many descriptions were cut to 200 characters (AC-3.6). */
  shortened: number;
};

export function buildPreview({
  tables,
  month,
  matches,
  repeats,
  decisions,
  again = new Map(),
}: {
  tables: readonly ImportTable[];
  month: Month;
  matches: Matches;
  repeats: ImportRepeats;
  /** By the row's key. */
  decisions: ReadonlyMap<string, Decision>;
  /** Corrected rows that need an answer again, as they were corrected. */
  again?: ReadonlyMap<string, ImportRow>;
}): ImportPreview {
  const read = readRows(tables, month);
  const rows = markRepeats(matchRows(read, matches), repeats).map((row) => {
    const decision = decisions.get(row.key);
    if (again.has(row.key)) return again.get(row.key)!;
    if (decision === undefined || row.unanswered || !canDecide(row, decision)) return row;
    const decided = applyDecision(row, decision, month);
    return decided.ok ? decided.row : row;
  });

  const waits = (row: ImportRow) => row.unanswered || row.reasons.length > 0;
  const included = rows.filter((row) => row.out === null && !waits(row));
  const expenses = included.filter((row) => row.kind === "expense");
  const incomes = included.filter((row) => row.kind === "income");
  const sum = (list: ImportRow[]) => list.reduce((so, row) => so + (row.amount ?? 0), 0);
  const totals = { expenses: sum(expenses), incomes: sum(incomes) };
  return {
    expenses,
    incomes,
    leftOut: rows.filter((row) => row.out !== null),
    undecided: rows.filter((row) => row.out === null && waits(row)),
    totals: { ...totals, left: totals.incomes - totals.expenses },
    sheetTotals: sheetTotals(read),
    shortened: included.filter((row) => row.shortened).length,
  };
}
