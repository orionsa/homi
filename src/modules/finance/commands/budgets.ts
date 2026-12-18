import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { toAgorot } from "@/lib/money";
import { firstDayOf, monthOf, todayIn, type Month } from "@/lib/months";

import { checkBudgetAlerts } from "../budget-alerts";
import { requireMember } from "../current";
import { FinanceError, refusalsAsFinanceErrors } from "../errors";
import { idSchema, removeBudgetSchema, setBudgetSchema } from "../schemas";

/**
 * Budgets (spec 009, User Story 1; research R1): a category's monthly
 * amount from a month on.
 *
 * Setting, changing and removing always act on the house's **current
 * month**: they insert this month's row, or update it if there is one.
 * Rows of earlier months are never touched, so past months keep the budget
 * they had (AC-1.3, AC-4.6). Removing writes an empty amount ("no budget
 * from this month on"); nothing is deleted (AC-8.3). Every change is in the
 * house's audit log through the table's triggers.
 */

/**
 * Gives a category this amount from the current month on (AC-1.2, AC-1.3).
 * Refuses `not-found` for a category that isn't the house's or is deleted;
 * an amount of 0 or out of range is refused by the schema, with the
 * amount's own reason (as on the expense form).
 */
export async function setBudget(tx: Transaction, input: unknown): Promise<void> {
  const { house } = await requireMember(tx);
  const { categoryId, amount } = setBudgetSchema.parse(input);
  await assertBudgetCategory(tx, house.id, categoryId);
  await writeThisMonth(tx, house.id, categoryId, currentMonth(house.timeZone), amount);
  // A budget set below what's already spent this month alerts at once (AC-2.8).
  await checkBudgetAlerts(tx, [categoryId]);
}

/**
 * Ends a category's budget from the current month on (AC-1.4) and answers
 * the amount it had this month, for the undo toast (undo calls `setBudget`
 * with it). Refuses `not-found`, and `no-budget` when the category has no
 * budget this month.
 */
export async function removeBudget(
  tx: Transaction,
  input: unknown,
): Promise<{ previousAmount: number }> {
  const { house } = await requireMember(tx);
  const { categoryId } = removeBudgetSchema.parse(input);
  await assertBudgetCategory(tx, house.id, categoryId);
  const month = currentMonth(house.timeZone);
  const previous = await budgetRowFor(tx, house.id, categoryId, month);
  if (!previous || previous.amount === null) throw new FinanceError("no-budget");
  await writeThisMonth(tx, house.id, categoryId, month, null);
  return { previousAmount: toAgorot(previous.amount) };
}

function currentMonth(timeZone: string): Month {
  return monthOf(todayIn(timeZone));
}

/**
 * The category is the house's and isn't deleted (hidden is fine, AC-1.5).
 * Its row is locked until commit, so budget changes to one category happen
 * one after another: a removal can't read one month's amount while a
 * change to it is being saved (the amount Undo puts back stays right).
 */
async function assertBudgetCategory(
  tx: Transaction,
  houseId: string,
  categoryId: string,
): Promise<void> {
  const parsed = idSchema.safeParse(categoryId);
  if (!parsed.success) throw new FinanceError("not-found");
  const category = await tx
    .selectFrom("finance.categories")
    .select("id")
    .where("id", "=", parsed.data)
    .where("house_id", "=", houseId)
    .where("deleted_at", "is", null)
    .forUpdate()
    .executeTakeFirst();
  if (!category) throw new FinanceError("not-found");
}

/** The budget row that applies in `month`: the latest one on or before it. */
async function budgetRowFor(tx: Transaction, houseId: string, categoryId: string, month: Month) {
  return tx
    .selectFrom("finance.budgets")
    .select(["id", "amount", sql<string>`to_char(starts_on, 'YYYY-MM')`.as("starts_on")])
    .where("house_id", "=", houseId)
    .where("category_id", "=", categoryId)
    .where("deleted_at", "is", null)
    .where(sql<boolean>`starts_on <= ${firstDayOf(month)}::date`)
    .orderBy("starts_on", "desc")
    .limit(1)
    .executeTakeFirst();
}

/**
 * Inserts this month's row, or updates it when there is one. One statement
 * on the `budgets_once` index, so two changes at the same moment can't add
 * two rows for the month.
 */
async function writeThisMonth(
  tx: Transaction,
  houseId: string,
  categoryId: string,
  month: Month,
  amount: number | null,
): Promise<void> {
  await refusalsAsFinanceErrors(() =>
    sql`
      insert into finance.budgets (house_id, category_id, starts_on, amount)
      values (${houseId}, ${categoryId}, ${firstDayOf(month)}::date, ${amount})
      on conflict (house_id, category_id, starts_on) where deleted_at is null
      do update set amount = excluded.amount`.execute(tx),
  );
}
