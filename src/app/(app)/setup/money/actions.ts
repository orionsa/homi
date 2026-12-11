"use server";

import { revalidatePath } from "next/cache";

import { withUserTransaction } from "@/lib/db/transaction";
import { saveMoneyBasics, type FinanceErrorCode } from "@/modules/finance";

import { moneyAction, moneyErrorOf } from "../../(shell)/money/money-server";
import { COMMON_BILLS } from "./common-bills";

export type MoneyBasicsState = { error: { code: FinanceErrorCode } } | { done: true } | null;

/**
 * Saves "Money basics" (spec 003, AC-8.3): the filled-in contributions and
 * bills, then the step is finished. Gated like every money action.
 */
export async function saveMoneyBasicsAction(
  _previous: MoneyBasicsState,
  formData: FormData,
): Promise<MoneyBasicsState> {
  const user = await moneyAction("/setup/money");
  const field = (name: string) => String(formData.get(name) ?? "");
  const contributions = formData.getAll("contributionMember").map((memberId, index) => ({
    memberId: String(memberId),
    name: String(formData.getAll("contributionName")[index] ?? ""),
    amount: String(formData.getAll("contributionAmount")[index] ?? ""),
  }));
  const bills = COMMON_BILLS.map((bill) => {
    const frequency = field(`${bill.key}-frequency`) || bill.frequency;
    const counting = frequency === bill.frequency ? bill.counting : "paid_month";
    return {
      name: field(`${bill.key}-name`),
      amount: field(`${bill.key}-amount`),
      categoryId: field(`${bill.key}-categoryId`),
      frequency,
      isFixed: field(`${bill.key}-kind`) !== "variable",
      counting,
      spreadSide: counting === "spread" ? "before" : null,
      firstDueOn: field(`${bill.key}-firstDueOn`),
    };
  });
  try {
    await withUserTransaction(user, (tx) => saveMoneyBasics(tx, { contributions, bills }));
  } catch (error) {
    return { error: { code: moneyErrorOf(error).code } };
  }
  revalidatePath("/", "layout");
  return { done: true };
}
