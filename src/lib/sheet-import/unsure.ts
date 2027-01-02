import { MAX_AGOROT } from "@/lib/money";
import type { Month } from "@/lib/months";

import { daysIn } from "./read-cells";
import type { ReadRow } from "./read-rows";

/**
 * The rows Homi isn't sure about, and what the adult decides about a row (spec
 * 015, AC-3.7, AC-3.9 to AC-3.11; research R7, R14). Pure.
 */

/** Why a row is unsure, in the review's order. */
export const UNSURE_REASONS = [
  /** Corrected to a category that isn't there any more. */
  "category-gone",
  "unreadable-amount",
  "negative",
  "currency",
  "impossible-day",
  "other-month",
  "lone",
  "repeat",
] as const;
export type UnsureReason = (typeof UNSURE_REASONS)[number];

/** Why a row stays out of the import (AC-3.2). */
export type OutReason = "no-amount" | "zero" | "total" | "name-skipped" | "not-ticked" | "left-out";

/** One of the house's categories, or one this import will make. */
export type CategoryTarget = { id: string } | { ref: string };

/** A row as it will be imported, once it has everything it needs. */
export type ImportRow = Pick<ReadRow, "key" | "table" | "number" | "kind" | "says"> & {
  /** Null until it's corrected. */
  amount: number | null;
  day: number | null;
  /** For an expense: null until its old name is matched. */
  category: CategoryTarget | null;
  isMust: boolean;
  /** For an income: whose, or null for the household's. */
  memberId: string | null;
  description: string;
  /** The description was longer than Homi keeps (AC-3.6). */
  shortened: boolean;
  reasons: UnsureReason[];
  out: OutReason | null;
  /** An old name or value it depends on has no answer yet. */
  unanswered: boolean;
};

/** What's already in Homi in the chosen month, with how many of each. */
export type ImportRepeats = {
  expenses: { categoryId: string; amount: number; count: number }[];
  incomes: { memberId: string | null; amount: number; count: number }[];
};

/**
 * The rows with "Already in Homi?" added to the ones that look like something
 * already there. Each one in Homi marks only one row (AC-3.7).
 */
export function markRepeats(rows: readonly ImportRow[], repeats: ImportRepeats): ImportRow[] {
  const left = new Map<string, number>();
  for (const { categoryId, amount, count } of repeats.expenses) {
    left.set(`expense ${categoryId} ${amount}`, count);
  }
  for (const { memberId, amount, count } of repeats.incomes) {
    left.set(`income ${memberId} ${amount}`, count);
  }
  return rows.map((row) => {
    if (row.out !== null || row.unanswered || row.amount === null) return row;
    const whose =
      row.kind === "income"
        ? `${row.memberId}`
        : // A category that doesn't exist yet has nothing in it.
          row.category !== null && "id" in row.category
          ? row.category.id
          : null;
    const key = `${row.kind} ${whose} ${row.amount}`;
    const count = left.get(key) ?? 0;
    if (whose === null || count === 0) return row;
    left.set(key, count - 1);
    return { ...row, reasons: [...row.reasons, "repeat"] };
  });
}

export type UnsureGroup = {
  reason: UnsureReason;
  rows: ImportRow[];
  /** Whether all of them can be imported as they are. */
  canImport: boolean;
};

/** The review's groups: each unsure row once, under its first reason (AC-3.9). */
export function findUnsure(rows: readonly ImportRow[]): UnsureGroup[] {
  return UNSURE_REASONS.flatMap((reason) => {
    const group = rows.filter((row) => row.out === null && row.reasons[0] === reason);
    return group.length > 0
      ? [{ reason, rows: group, canImport: group.every(canImportAsItIs) }]
      : [];
  });
}

/** Only a row with a valid amount and day (AC-3.10). */
export const canImportAsItIs = (row: ImportRow): boolean =>
  row.amount !== null && row.day !== null && !row.reasons.includes("category-gone");

/**
 * Whether the adult can decide about it. One that's out by itself has nothing
 * to decide, except a row Homi took for a total: that can be a mistake.
 */
export const canDecide = (row: ImportRow, decision: Decision): boolean =>
  row.out === null ||
  (row.out === "total" && row.kind === "expense" && decision.kind === "correct");

/** What a correction sets: everything that can be changed about the row. */
export type Correction = {
  amount: number;
  day: number;
  category: CategoryTarget | null;
  isMust: boolean;
  memberId: string | null;
  description: string;
};
export type Decision =
  { kind: "import" } | { kind: "leave" } | { kind: "correct"; values: Correction };

export type Decided =
  | { ok: true; row: ImportRow }
  | { ok: false; error: "amount" | "day" | "category" | "description" };

/** The longest description Homi keeps, as finance's own rule. */
export const MAX_DESCRIPTION = 200;

/** The row after the decision, or what about it isn't valid. */
export function applyDecision(row: ImportRow, decision: Decision, month: Month): Decided {
  const settled = { ...row, reasons: [], out: null };
  if (decision.kind === "leave") return { ok: true, row: { ...settled, out: "left-out" } };
  if (decision.kind === "import") {
    if (row.amount === null) return { ok: false, error: "amount" };
    if (row.day === null) return { ok: false, error: "day" };
    return { ok: true, row: settled };
  }
  const { amount, day, category, isMust, memberId, description } = decision.values;
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_AGOROT) {
    return { ok: false, error: "amount" };
  }
  if (!Number.isInteger(day) || day < 1 || day > daysIn(month)) return { ok: false, error: "day" };
  if (description.length > MAX_DESCRIPTION) return { ok: false, error: "description" };
  if (row.kind === "income") {
    return { ok: true, row: { ...settled, amount, memberId, description, shortened: false } };
  }
  if (category === null) return { ok: false, error: "category" };
  return {
    ok: true,
    row: { ...settled, amount, day, category, isMust, description, shortened: false },
  };
}
