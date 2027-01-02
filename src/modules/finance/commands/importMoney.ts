import { randomUUID } from "node:crypto";

import type { Transaction } from "@/lib/db/transaction";
import { canImportInto, firstDayOf, lastDayOf, todayIn } from "@/lib/months";

import { requireAdult } from "../current";
import { FinanceError, refusalsAsFinanceErrors } from "../errors";
import { assertActiveAdults } from "../members";
import { importSchema, MAX_IMPORT_ROWS, type ImportCategory } from "../schemas";
import { addCategoriesNamed } from "./categories";
import { rememberAnswers } from "./import-answers";

/** Rows sent to the database at once (research R6). */
const GROUP = 500;

export type ImportResult = { expenses: number; incomes: number };

/**
 * Saves one past month of an old spreadsheet as the house's own money (spec
 * 015, AC-1.9; research R6), all of it or nothing: the import itself, its new
 * categories, its expenses and income, and the answers to remember.
 *
 * The page makes the import's id, and it's the first thing saved. Sending the
 * same import again, even at the same moment, finds it there, adds nothing and
 * returns the first result.
 *
 * No budget alerts and no notifications (FR-007): those are about the current
 * month, and an import is only for a month that's over.
 */
export async function importMoney(tx: Transaction, input: unknown): Promise<ImportResult> {
  const { house } = await requireAdult(tx);
  const wanted = importSchema.parse(input);
  const { month, expenses, incomes } = wanted;
  const into = canImportInto(month, todayIn(house.timeZone));
  if (into !== "ok") throw new FinanceError(into === "not-over" ? "month-not-over" : "too-old");
  if (expenses.length + incomes.length > MAX_IMPORT_ROWS) throw new FinanceError("too-many-rows");
  const days = Number(lastDayOf(month).slice(8));
  if (expenses.some(({ day }) => day > days)) throw new FinanceError("invalid");

  return refusalsAsFinanceErrors(async () => {
    const added = await tx
      .insertInto("finance.imports")
      .values({
        id: wanted.id,
        house_id: house.id,
        google_file_id: wanted.spreadsheet.fileId,
        spreadsheet_name: wanted.spreadsheet.name,
        month: firstDayOf(month),
        expense_count: expenses.length,
        income_count: incomes.length,
      })
      .onConflict((conflict) => conflict.column("id").doNothing())
      .returning("id")
      .executeTakeFirst();
    if (!added) return firstResult(tx, house.id, wanted.id);

    await assertActiveAdults(tx, [
      wanted.payerId,
      ...incomes.flatMap(({ memberId }) => memberId ?? []),
      ...wanted.matches.flatMap((match) =>
        match.kind === "income" && match.to !== "skip" ? (match.to.memberId ?? []) : [],
      ),
    ]);

    // New ones first: that locks the house's categories in one go, so two
    // imports at once wait for each other.
    const made = await addCategoriesNamed(
      tx,
      house.id,
      wanted.newCategories.map(({ name }) => name),
    );
    const byRef = new Map(wanted.newCategories.map(({ ref }, index) => [ref, made[index]!]));
    const categoryId = (target: ImportCategory): string => {
      const id = "id" in target ? target.id : byRef.get(target.ref);
      if (id === undefined) throw new FinanceError("invalid");
      return id;
    };
    await assertCategoriesStillThere(tx, house.id, [
      ...expenses.map(({ category }) => category),
      ...wanted.matches.flatMap((match) =>
        match.kind === "category" && match.to !== "skip" ? match.to : [],
      ),
    ]);

    for (const group of groupsOf(expenses)) {
      const rows = group.map((expense) => ({ ...expense, id: randomUUID() }));
      await tx
        .insertInto("finance.expenses")
        .values(
          rows.map((row) => ({
            id: row.id,
            house_id: house.id,
            amount: row.amount,
            category_id: categoryId(row.category),
            is_must: row.isMust,
            paid_on: `${month}-${String(row.day).padStart(2, "0")}`,
            paid_by: wanted.payerId,
            description: row.description,
            source: "import",
            source_id: wanted.id,
          })),
        )
        .execute();
      // Each counts whole in its own month (data-model.md, "Rules when
      // saving"); the database checks that at the commit, as for any expense.
      await tx
        .insertInto("finance.expense_months")
        .values(
          rows.map((row) => ({
            house_id: house.id,
            expense_id: row.id,
            month: firstDayOf(month),
            amount: row.amount,
            refunded: 0,
          })),
        )
        .execute();
    }

    for (const group of groupsOf(incomes)) {
      await tx
        .insertInto("finance.income_entries")
        .values(
          group.map((income) => ({
            house_id: house.id,
            source: "one_off",
            member_id: income.memberId,
            month: firstDayOf(month),
            received_on: firstDayOf(month),
            amount: income.amount,
            description: income.description,
            import_id: wanted.id,
          })),
        )
        .execute();
    }

    await rememberAnswers(tx, house.id, wanted.layouts, wanted.matches, categoryId);
    return { expenses: expenses.length, incomes: incomes.length };
  });
}

/** What the same import did the first time. */
async function firstResult(tx: Transaction, houseId: string, id: string): Promise<ImportResult> {
  const first = await tx
    .selectFrom("finance.imports")
    .select(["expense_count", "income_count", "deleted_at"])
    .where("id", "=", id)
    .where("house_id", "=", houseId)
    .executeTakeFirst();
  // Another house's id: nothing of ours.
  if (!first) throw new FinanceError("invalid");
  if (first.deleted_at !== null) throw new FinanceError("import-undone");
  return { expenses: first.expense_count, incomes: first.income_count };
}

/**
 * The chosen categories are still the house's, and stay so until the commit.
 * One deleted meanwhile is refused by name: `category-gone` says which.
 */
async function assertCategoriesStillThere(
  tx: Transaction,
  houseId: string,
  targets: readonly ImportCategory[],
): Promise<void> {
  const ids = [...new Set(targets.flatMap((target) => ("id" in target ? target.id : [])))];
  if (ids.length === 0) return;
  const there = await tx
    .selectFrom("finance.categories")
    .select("id")
    .where("id", "in", ids)
    .where("house_id", "=", houseId)
    .where("deleted_at", "is", null)
    .orderBy("id")
    .forShare()
    .execute();
  const known = new Set(there.map((row) => row.id));
  const gone = ids.filter((id) => !known.has(id));
  if (gone.length > 0) throw new FinanceError("category-gone", undefined, gone);
}

const groupsOf = <T>(rows: readonly T[]): T[][] =>
  Array.from({ length: Math.ceil(rows.length / GROUP) }, (_, index) =>
    rows.slice(index * GROUP, (index + 1) * GROUP),
  );
