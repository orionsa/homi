import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatDate } from "@/lib/format";
import { listDeletedTasks } from "@/modules/tasks";
import { Card, EmptyState, Text, Trash2 } from "@/ui";

import { tasksPage } from "../tasks-server";
import { TasksScreen } from "../TasksScreen";
import { RestoreTaskButton } from "./RestoreTaskButton";

/**
 * "Deleted tasks" (spec 007, AC-1.10; contracts/routes.md `/tasks/deleted`):
 * the house's deleted tasks, newest first, with who deleted them and when,
 * and "Restore" on each.
 */
export default async function DeletedTasksPage() {
  const { user, house } = await tasksPage();
  const t = await getTranslations("tasks");
  const tasks = await withUserTransaction(user, (tx) => listDeletedTasks(tx));

  return (
    <TasksScreen title={t("deletedPage.title")} back="/tasks">
      {tasks.length === 0 ? (
        <EmptyState icon={Trash2} title={t("deletedPage.empty")} />
      ) : (
        <ul className="flex flex-col gap-3">
          {tasks.map((task) => {
            const when = formatDate(task.deletedAt, house.timeZone);
            return (
              <li key={task.id}>
                <Card>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-col gap-1">
                      <Text truncate userText>
                        {task.title}
                      </Text>
                      <Text variant="caption" tone="muted">
                        {task.deletedBy
                          ? t("deletedPage.by", { name: task.deletedBy.name, date: when })
                          : t("deletedPage.byUnknown", { date: when })}
                      </Text>
                      {task.repeating ? (
                        <Text variant="caption" tone="muted">
                          {t("deletedPage.repeating", { count: task.count })}
                        </Text>
                      ) : null}
                    </div>
                    <RestoreTaskButton taskId={task.id} />
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </TasksScreen>
  );
}
