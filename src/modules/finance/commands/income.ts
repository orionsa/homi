import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { firstDayOf, monthOf, todayIn } from "@/lib/months";
import { listHousesForJobs } from "@/modules/identity";

import { requireMember } from "../current";
import { FinanceError, refusalsAsFinanceErrors } from "../errors";
import { addDueIncome } from "../income-due";
import { assertActiveAdult } from "../members";
import {
  createRecurringIncomeSchema,
  idSchema,
  monthSchema,
  scopeSchema,
  updateRecurringIncomeSchema,
} from "../schemas";

/**
 * Recurring income (spec 003, User Story 4; research R8): each adult's
 * contribution, the household's child allowance. Set up once; one entry a
 * month is added by itself (`addDueIncome`).
 */

/** Sets up recurring income (AC-4.1); its months due so far are added at once. */
export async function createRecurringIncome(tx: Transaction, input: unknown): Promise<string> {
  const { house } = await requireMember(tx);
  const income = createRecurringIncomeSchema.parse(input);
  if (income.memberId !== null) await assertActiveAdult(tx, income.memberId);
  return refusalsAsFinanceErrors(async () => {
    const { id } = await tx
      .insertInto("finance.incomes")
      .values({
        house_id: house.id,
        name: income.name,
        member_id: income.memberId,
        starts_month: firstDayOf(income.startsMonth),
        ends_month: income.endsMonth === null ? null : firstDayOf(income.endsMonth),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await tx
      .insertInto("finance.income_versions")
      .values({
        house_id: house.id,
        income_id: id,
        effective_month: firstDayOf(income.startsMonth),
        amount: income.amount,
      })
      .execute();
    await addDueIncome(tx, house.id, todayIn(house.timeZone));
    return id;
  });
}

async function lockIncome(tx: Transaction, houseId: string, id: string, deleted = false) {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) throw new FinanceError("not-found");
  const row = await tx
    .selectFrom("finance.incomes")
    .select(["id", sql<string>`to_char(starts_month, 'YYYY-MM')`.as("starts_month"), "deleted_at"])
    .where("id", "=", parsed.data)
    .where("house_id", "=", houseId)
    .forUpdate()
    .executeTakeFirst();
  if (!row || (row.deleted_at !== null) !== deleted) throw new FinanceError("not-found");
  return row;
}

/**
 * Changes recurring income (AC-4.4, AC-4.6). Its name, whose it is and its
 * end month change the income itself (an end month stops it: no entry after
 * it). Its amount changes "just this month" (`scope: "this"`: only that
 * month's entry) or "from now on" (`scope: "from-now-on"`: from that month,
 * including entries already added for it and later); earlier months never
 * change.
 */
export async function updateRecurringIncome(
  tx: Transaction,
  id: string,
  input: unknown,
  options: { scope?: string; month?: string } = {},
): Promise<void> {
  const { house } = await requireMember(tx);
  const change = updateRecurringIncomeSchema.parse(input);
  const income = await lockIncome(tx, house.id, id);
  if (change.memberId) await assertActiveAdult(tx, change.memberId);
  if (change.endsMonth && change.endsMonth < income.starts_month) {
    throw new FinanceError("invalid");
  }
  await refusalsAsFinanceErrors(async () => {
    if (
      change.name !== undefined ||
      change.memberId !== undefined ||
      change.endsMonth !== undefined
    ) {
      await tx
        .updateTable("finance.incomes")
        .set({
          ...(change.name !== undefined ? { name: change.name } : {}),
          ...(change.memberId !== undefined ? { member_id: change.memberId } : {}),
          ...(change.endsMonth !== undefined
            ? { ends_month: change.endsMonth === null ? null : firstDayOf(change.endsMonth) }
            : {}),
        })
        .where("id", "=", income.id)
        .execute();
    }
    if (change.amount !== undefined) {
      const month = monthSchema.safeParse(options.month);
      if (!month.success) throw new FinanceError("not-found");
      const scope = scopeSchema.parse(options.scope ?? "this");
      if (scope === "this") {
        const result = await tx
          .updateTable("finance.income_entries")
          .set({ amount: change.amount })
          .where("income_id", "=", income.id)
          .where(sql<boolean>`month = ${firstDayOf(month.data)}::date`)
          .where("deleted_at", "is", null)
          .executeTakeFirst();
        if (result.numUpdatedRows === 0n) throw new FinanceError("not-found");
      } else {
        const existing = await tx
          .selectFrom("finance.income_versions")
          .select("id")
          .where("income_id", "=", income.id)
          .where(sql<boolean>`effective_month = ${firstDayOf(month.data)}::date`)
          .where("deleted_at", "is", null)
          .executeTakeFirst();
        if (existing) {
          await tx
            .updateTable("finance.income_versions")
            .set({ amount: change.amount })
            .where("id", "=", existing.id)
            .execute();
        } else {
          await tx
            .insertInto("finance.income_versions")
            .values({
              house_id: house.id,
              income_id: income.id,
              effective_month: firstDayOf(month.data),
              amount: change.amount,
            })
            .execute();
        }
        // From that month on means every later month too (AC-4.4): later
        // versions and the entries already added take the new amount, so no
        // later month goes back to an older one.
        await tx
          .updateTable("finance.income_versions")
          .set({ amount: change.amount })
          .where("income_id", "=", income.id)
          .where(sql<boolean>`effective_month > ${firstDayOf(month.data)}::date`)
          .where("deleted_at", "is", null)
          .execute();
        await tx
          .updateTable("finance.income_entries")
          .set({ amount: change.amount })
          .where("income_id", "=", income.id)
          .where(sql<boolean>`month >= ${firstDayOf(month.data)}::date`)
          .where("deleted_at", "is", null)
          .execute();
      }
    }
    await addDueIncome(tx, house.id, todayIn(house.timeZone));
  });
}

/** Deletes recurring income (AC-4.6): no more entries; the ones already added stay. */
export async function deleteRecurringIncome(tx: Transaction, id: string): Promise<void> {
  const { house } = await requireMember(tx);
  const income = await lockIncome(tx, house.id, id);
  await tx
    .updateTable("finance.incomes")
    .set({ deleted_at: sql`now()` })
    .where("id", "=", income.id)
    .execute();
}

/**
 * Brings deleted recurring income back (AC-4.6): it continues from this
 * month; the months missed while it was deleted aren't added.
 */
export async function restoreRecurringIncome(tx: Transaction, id: string): Promise<void> {
  const { house } = await requireMember(tx);
  const income = await lockIncome(tx, house.id, id, true);
  const today = todayIn(house.timeZone);
  await tx
    .updateTable("finance.incomes")
    .set({ deleted_at: null, resumes_month: firstDayOf(monthOf(today)) })
    .where("id", "=", income.id)
    .execute();
  await addDueIncome(tx, house.id, today);
}

/**
 * Adds the house's recurring income that is due and missing (AC-4.2). Every
 * screen that shows income or the balance calls it before reading, so a new
 * month's income is there even when the job hasn't run. Adds nothing when
 * every month is there.
 *
 * @returns how many entries were added
 */
export async function addMissingIncome(tx: Transaction): Promise<number> {
  const { house } = await requireMember(tx);
  return addDueIncome(tx, house.id, todayIn(house.timeZone));
}

/**
 * The `finance-income` job's work (AC-4.2, AC-9.5; research R8): the due
 * entries of every house that isn't deleted, each for its own today. Runs
 * in the job's system transaction; its rows have no member as author, which
 * the audit log shows as "Homi".
 *
 * @returns how many entries were added
 */
export async function addDueIncomeForAllHouses(
  tx: Transaction,
  now: Date = new Date(),
): Promise<number> {
  let added = 0;
  for (const house of await listHousesForJobs(tx)) {
    added += await addDueIncome(tx, house.id, todayIn(house.timeZone, now));
  }
  return added;
}

/**
 * Ends a member's recurring income with this month (spec 003, AC-4.7;
 * research R9), when they're removed from the house or leave it: no entry
 * for a later month is added; entries already added stay. The remove and
 * leave actions call it before identity's own change, in the same
 * transaction, so the audit log shows it as part of the removal, by the
 * person who removed (or left).
 */
export async function endIncomeOf(tx: Transaction, memberId: string): Promise<void> {
  const { house } = await requireMember(tx);
  const member = idSchema.parse(memberId);
  const thisMonth = firstDayOf(monthOf(todayIn(house.timeZone)));
  await tx
    .updateTable("finance.incomes")
    .set({ ends_month: thisMonth })
    .where("house_id", "=", house.id)
    .where("member_id", "=", member)
    .where("deleted_at", "is", null)
    .where(sql<boolean>`(ends_month is null or ends_month > ${thisMonth}::date)`)
    .execute();
}
