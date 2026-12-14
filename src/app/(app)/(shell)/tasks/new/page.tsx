import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { safeNext } from "@/lib/safe-next";

import { taskFormData } from "../form-data";
import { TaskForm } from "../TaskForm";
import { tasksPage } from "../tasks-server";
import { TasksScreen } from "../TasksScreen";

/**
 * Quick add for a task (spec 007, AC-1.1, AC-1.5; contracts/routes.md
 * `/tasks/new`): reached from "+ Task" and from Tasks; afterwards back where
 * the person came from (`?back=`, same-site paths only).
 */
export default async function NewTaskPage({
  searchParams,
}: {
  searchParams: Promise<{ back?: string | string[] }>;
}) {
  const { user, member } = await tasksPage();
  const { back: backParam } = await searchParams;
  const back = safeNext(typeof backParam === "string" ? backParam : undefined, "/tasks");
  const t = await getTranslations("tasks.form");
  const data = await withUserTransaction(user, (tx) => taskFormData(tx, member, t("me")));
  return (
    <TasksScreen title={t("newTitle")} back={back} form>
      <TaskForm
        {...data}
        back={back}
        values={{ title: "", dueOn: "", assigneeId: "", description: "", forWhom: [] }}
      />
    </TasksScreen>
  );
}
