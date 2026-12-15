import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import { isReleased } from "@/lib/release";
import { safeNext } from "@/lib/safe-next";
import { findDefaultCategory } from "@/modules/finance";
import { getTaskForExpense } from "@/modules/tasks";
import { MoneyScreen } from "../../MoneyScreen";

import { moneyPage } from "../../money-server";
import { ExpenseForm } from "../ExpenseForm";
import { expenseFormData } from "../form-data";

/**
 * Quick add (spec 003, AC-1.1–1.4, SC-001; contracts/routes.md
 * `/money/expenses/new`): reached from "+ Expense" on the home screen and
 * the money screen; afterwards back where the person came from (`?back=`,
 * same-site paths only).
 *
 * From "Did this cost anything?" (spec 007, AC-8.2; research R9), `?task=`
 * names the task: the form opens with its title as the description, Home
 * maintenance (or the first visible category when that one is hidden or
 * deleted), the assignee as payer (the person here when it has none, or
 * when the assignee can't pay, such as a kid) and today. Every field can
 * still be changed, and "More details" starts open so the prefilled
 * description and payer can be seen. A task id that isn't one of the house's tasks, or
 * tasks not released, is ignored: a plain new expense.
 */
export default async function NewExpensePage({
  searchParams,
}: {
  searchParams: Promise<{ back?: string | string[]; task?: string | string[] }>;
}) {
  const { user, member, house } = await moneyPage();
  const { back: backParam, task: taskParam } = await searchParams;
  const back = safeNext(typeof backParam === "string" ? backParam : undefined, "/money");
  const t = await getTranslations("money");
  const wantsTask = typeof taskParam === "string" && (await isReleased("tasks"));
  const { data, task, homeMaintenance } = await withUserTransaction(user, async (tx) => ({
    data: await expenseFormData(tx),
    task: wantsTask ? await getTaskForExpense(tx, taskParam) : null,
    homeMaintenance: wantsTask ? await findDefaultCategory(tx, "home_maintenance") : null,
  }));
  // The form offers visible categories only, so a hidden Home maintenance isn't among them.
  const categoryId = task
    ? ((data.categories.find((category) => category.id === homeMaintenance) ?? data.categories[0])
        ?.id ?? null)
    : null;
  const payer =
    task?.assigneeId && data.payers.some((each) => each.id === task.assigneeId)
      ? task.assigneeId
      : member.id;
  return (
    <MoneyScreen title={t("expense.newTitle")} section="month" back={back} form>
      <ExpenseForm
        {...data}
        back={back}
        {...(task ? { taskId: task.id } : {})}
        detailsOpen={task !== null}
        values={{
          categoryId,
          isMust: true,
          paidOn: todayIn(house.timeZone),
          paidBy: payer,
          paymentMethod: "",
          description: task?.title ?? "",
          forWhom: [],
          tags: [],
          store: null,
        }}
      />
    </MoneyScreen>
  );
}
