import type { Month } from "@/lib/months";
import {
  applyDecision,
  buildPreview,
  canDecide,
  findUnsure,
  markRepeats,
  matchRows,
  type Decision,
  type ImportPreview,
  type ImportRow,
  type UnsureGroup,
} from "@/lib/sheet-import";

import { importTables, type Answers } from "./import-answers";
import type { ImportHouse, Matching } from "./import-matches";

/**
 * Steps 4 and 5 of an import: the rows Homi isn't sure about, what the adult
 * decided, and what will be imported (spec 015, AC-3.1 to AC-3.11; research
 * R14). Pure.
 */

export type Review = {
  /** Every row as the matching makes it, before any decision, by its key. */
  rows: ReadonlyMap<string, ImportRow>;
  /** The unsure rows by reason, decided or not. */
  groups: UnsureGroup[];
  /** The decisions that still fit their rows. */
  decisions: ReadonlyMap<string, Decision>;
  preview: ImportPreview;
};

/** Null until what's in Homi in that month was looked up. */
export function reviewOf(
  answers: Answers,
  month: Month,
  house: ImportHouse,
  matching: Matching,
): Review | null {
  const { repeats } = answers;
  if (repeats === null || repeats.month !== month) return null;
  const { matches } = matching;
  const rows = markRepeats(matchRows(matching.rows, matches), repeats);
  const decisions = new Map<string, Decision>();
  /** Corrected to a category that's gone: asked about again, with the rest of the correction. */
  const again = new Map<string, ImportRow>();
  for (const row of rows) {
    const made = answers.decisions.get(row.key);
    if (!made || row.unanswered || made.seen !== looksOf(row, made.decision)) continue;
    const { decision } = made;
    if (!canDecide(row, decision)) continue;
    const decided = applyDecision(row, decision, month);
    if (!decided.ok) continue;
    if (categoryThere(decision, house, matching)) decisions.set(row.key, decision);
    else again.set(row.key, { ...decided.row, category: null, reasons: ["category-gone"] });
  }
  const shown = rows.map((row) => again.get(row.key) ?? row);
  return {
    rows: new Map(shown.map((row) => [row.key, row])),
    groups: findUnsure(shown),
    decisions,
    preview: buildPreview({
      ...{ tables: importTables(answers), month, matches, repeats, decisions, again },
    }),
  };
}

/** A correction's category can be deleted, or its new category dropped, after it was made. */
function categoryThere(decision: Decision, house: ImportHouse, matching: Matching): boolean {
  const category = decision.kind === "correct" ? decision.values.category : null;
  if (category === null) return true;
  return "ref" in category
    ? matching.newCategories.some(({ ref }) => ref === category.ref)
    : house.categories.some(({ id }) => id === category.id);
}

/**
 * What a decision was made about. "As it is" holds only while the row, and why
 * it's unsure, are the same; the others while the sheet says the same.
 */
const looksOf = (row: ImportRow, decision: Decision): string =>
  JSON.stringify(
    decision.kind === "import"
      ? [row.kind, row.says, row.reasons, row.amount, row.day]
      : [row.kind, row.says],
  );

/** Decides about rows; null takes their decision back. */
export function decide(
  answers: Answers,
  rows: readonly ImportRow[],
  decision: Decision | null,
): Answers {
  const decisions = new Map(answers.decisions);
  for (const row of rows) {
    if (decision === null) decisions.delete(row.key);
    else decisions.set(row.key, { decision, seen: looksOf(row, decision) });
  }
  return { ...answers, decisions };
}

/** "Import all as they are": a row the adult already corrected stays corrected. */
export const importAll = (answers: Answers, review: Review, group: UnsureGroup): Answers =>
  decide(
    answers,
    group.rows.filter(({ key }) => review.decisions.get(key)?.kind !== "correct"),
    { kind: "import" },
  );

export const leaveAll = (answers: Answers, group: UnsureGroup): Answers =>
  decide(answers, group.rows, { kind: "leave" });
