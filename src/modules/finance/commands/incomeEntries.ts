import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { firstDayOf, monthOf, todayIn } from "@/lib/months";

import { requireMember } from "../current";
import { FinanceError, refusalsAsFinanceErrors } from "../errors";
import { assertActiveAdult } from "../members";
import { idSchema, oneOffIncomeSchema, updateIncomeEntrySchema } from "../schemas";
import { assertImportNotUndone } from "./undoImport";

/**
 * Income entries (spec 003, AC-4.3–4.5): one-off income, and changing,
 * deleting and restoring any month's entry.
 */

/**
 * Adds one-off income (AC-4.3): it counts in the month of its date. Whose:
 * an adult or admin of the house, or the household; the caller by default.
 */
export async function addOneOffIncome(tx: Transaction, input: unknown): Promise<string> {
  const { member, house } = await requireMember(tx);
  const income = oneOffIncomeSchema.parse(input);
  const owner = income.memberId === undefined ? member.id : income.memberId;
  if (owner !== null && income.memberId !== undefined) await assertActiveAdult(tx, owner);
  const receivedOn = income.receivedOn ?? todayIn(house.timeZone);
  return refusalsAsFinanceErrors(async () => {
    const { id } = await tx
      .insertInto("finance.income_entries")
      .values({
        house_id: house.id,
        source: "one_off",
        member_id: owner,
        month: firstDayOf(monthOf(receivedOn)),
        received_on: receivedOn,
        amount: income.amount,
        description: income.description ?? null,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return id;
  });
}

async function lockEntry(tx: Transaction, houseId: string, id: string, deleted = false) {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) throw new FinanceError("not-found");
  const row = await tx
    .selectFrom("finance.income_entries")
    .select(["id", "source", "import_id", "deleted_at"])
    .where("id", "=", parsed.data)
    .where("house_id", "=", houseId)
    .forUpdate()
    .executeTakeFirst();
  if (!row || (row.deleted_at !== null) !== deleted) throw new FinanceError("not-found");
  return row;
}

/**
 * Changes one entry (AC-4.4 "just this month", AC-4.5). A one-off entry's
 * amount, date (and so its month), whose and description can change; a
 * recurring month's entry keeps its month and owner (change the recurring
 * income for those).
 */
export async function updateIncomeEntry(
  tx: Transaction,
  id: string,
  input: unknown,
): Promise<void> {
  const { house } = await requireMember(tx);
  const change = updateIncomeEntrySchema.parse(input);
  const entry = await lockEntry(tx, house.id, id);
  const oneOff = entry.source === "one_off";
  if (oneOff && change.memberId) await assertActiveAdult(tx, change.memberId);
  await refusalsAsFinanceErrors(() =>
    tx
      .updateTable("finance.income_entries")
      .set({
        ...(change.amount !== undefined ? { amount: change.amount } : {}),
        ...(change.description !== undefined ? { description: change.description } : {}),
        ...(oneOff && change.receivedOn !== undefined
          ? { received_on: change.receivedOn, month: firstDayOf(monthOf(change.receivedOn)) }
          : {}),
        ...(oneOff && change.memberId !== undefined ? { member_id: change.memberId } : {}),
      })
      .where("id", "=", entry.id)
      .execute(),
  );
}

/** Deletes one entry (AC-4.5); the job never adds that month again. */
export async function deleteIncomeEntry(tx: Transaction, id: string): Promise<void> {
  const { house } = await requireMember(tx);
  const entry = await lockEntry(tx, house.id, id);
  await tx
    .updateTable("finance.income_entries")
    .set({ deleted_at: sql`now()` })
    .where("id", "=", entry.id)
    .execute();
}

/** Brings a deleted entry back unchanged (AC-4.5), unless its import was undone (spec 015, AC-5.4). */
export async function restoreIncomeEntry(tx: Transaction, id: string): Promise<void> {
  const { house } = await requireMember(tx);
  const entry = await lockEntry(tx, house.id, id, true);
  if (entry.import_id !== null) await assertImportNotUndone(tx, house.id, entry.import_id);
  await tx
    .updateTable("finance.income_entries")
    .set({ deleted_at: null })
    .where("id", "=", entry.id)
    .execute();
}
