import type { Transaction } from "@/lib/db/transaction";
import { monthOf, todayIn } from "@/lib/months";
import { finishSetupStep } from "@/modules/identity";

import { requireMember } from "../current";
import { moneyBasicsSchema } from "../schemas";
import { createBill } from "./createBill";
import { createRecurringIncome } from "./income";

/**
 * Saves "Money basics" (spec 003, AC-8.3): each filled-in contribution
 * becomes recurring income from this month, each filled-in bill a recurring
 * bill with its settings; empty lines are ignored. Then the house's
 * "money" setup step is finished (admins only, through identity). All in
 * the caller's one transaction.
 *
 * @returns how many incomes and bills were set up
 */
export async function saveMoneyBasics(
  tx: Transaction,
  input: unknown,
): Promise<{ incomes: number; bills: number }> {
  const { house } = await requireMember(tx);
  const basics = moneyBasicsSchema.parse(input);
  const thisMonth = monthOf(todayIn(house.timeZone));
  let incomes = 0;
  for (const line of basics.contributions) {
    if (line.amount === null) continue;
    await createRecurringIncome(tx, {
      name: line.name,
      amount: line.amount,
      memberId: line.memberId,
      startsMonth: thisMonth,
    });
    incomes += 1;
  }
  let bills = 0;
  for (const line of basics.bills) {
    if (line.amount === null) continue;
    await createBill(tx, {
      name: line.name,
      amount: line.amount,
      categoryId: line.categoryId,
      frequency: line.frequency,
      isFixed: line.isFixed,
      counting: line.counting,
      spreadSide: line.spreadSide,
      firstDueOn: line.firstDueOn,
    });
    bills += 1;
  }
  await finishSetupStep(tx, "money");
  return { incomes, bills };
}
