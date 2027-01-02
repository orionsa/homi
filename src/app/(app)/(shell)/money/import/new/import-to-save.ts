import type { Month } from "@/lib/months";
import { titlesKey, type ImportRow } from "@/lib/sheet-import";

import type { ImportToSave } from "../actions";
import { importTables, MAX_TABLES, type Answers, type ImportFile } from "./import-answers";
import type { Matching } from "./import-matches";
import type { Review } from "./import-review";

/**
 * Exactly what the preview shows, as it's sent to be saved (spec 015, AC-1.9),
 * with the answers to remember for the next month (AC-6.1, AC-6.2). Pure.
 */
export function importToSave({
  id,
  file,
  month,
  answers,
  matching,
  review,
}: {
  /** The import's own id: sending it twice saves it once. */
  id: string;
  file: ImportFile;
  month: Month;
  answers: Answers;
  matching: Matching;
  review: Review;
}): ImportToSave {
  const { expenses, incomes } = review.preview;
  // A new category is made only when an expense needs it, and remembered only then.
  const needed = new Set(
    expenses.flatMap(({ category }) => (category && "ref" in category ? category.ref : [])),
  );
  return {
    id,
    fileId: file.fileId,
    name: file.name,
    month,
    payerId: answers.payerId,
    newCategories: matching.newCategories
      .filter(({ ref }) => needed.has(ref))
      .map(({ ref, name }) => ({ ref, name })),
    expenses: expenses.map((row) => ({
      amount: whole(row, row.amount),
      day: whole(row, row.day),
      category: whole(row, row.category),
      isMust: row.isMust,
      description: row.description,
    })),
    incomes: incomes.map((row) => ({
      amount: whole(row, row.amount),
      memberId: row.memberId,
      description: row.description,
    })),
    layouts: importTables(answers)
      .flatMap(({ table, kind, columns }) => {
        const titles = titlesKey(table);
        return titles === null ? [] : [{ titles, kind, columns }];
      })
      .slice(0, MAX_TABLES),
    matches: [
      ...matching.categories.flatMap(({ key, to }) =>
        to === null || (to !== "skip" && "ref" in to && !needed.has(to.ref))
          ? []
          : [{ kind: "category" as const, oldName: key, to }],
      ),
      ...matching.must.flatMap(({ key, isMust }) =>
        isMust === null ? [] : [{ kind: "must" as const, oldName: key, isMust }],
      ),
      ...matching.incomes.map(({ key, to }) => ({
        kind: "income" as const,
        oldName: key,
        to: to ?? ("skip" as const),
      })),
    ],
  };
}

/** The preview has only whole rows; one that isn't would be a mistake of ours, and nothing is sent. */
function whole<T>(row: ImportRow, value: T | null): T {
  if (value === null) throw new Error(`Row ${row.key} isn't ready to be imported`);
  return value;
}
