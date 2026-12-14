import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { listMembers } from "@/modules/identity";
import { listTasks, TASK_VIEWS, type TaskView } from "@/modules/tasks";
import { Button, EmptyState, ListChecks, TaskRow, Trash2 } from "@/ui";

import { TakeButton } from "./TakeButton";
import { taskRowMaker } from "./task-rows";
import { tasksPage } from "./tasks-server";
import { TasksScreen } from "./TasksScreen";

/**
 * Tasks (spec 007; contracts/routes.md `/tasks?view=`): "My tasks" (the
 * default), "Open pool", where anyone can take a task with "I'll take it"
 * (AC-1.2, AC-1.3), and "Done", done and cancelled tasks newest first
 * (AC-1.6, AC-1.8). Each row shows when it's due, who has it or "Open", who
 * it's for and "Overdue" (AC-1.11). "Deleted tasks" is at the end (AC-1.10).
 * Adding a task is the frame's "+".
 */
export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const { user } = await tasksPage();
  const params = await searchParams;
  const view: TaskView = TASK_VIEWS.find((each) => each === params.view) ?? "mine";
  const t = await getTranslations("tasks");
  const { tasks, members } = await withUserTransaction(user, async (tx) => ({
    tasks: await listTasks(tx, view),
    members: await listMembers(tx),
  }));
  const rowOf = await taskRowMaker(members);

  return (
    <TasksScreen title={t("title")} section={view}>
      {tasks.length === 0 ? (
        <EmptyState icon={ListChecks} title={t(`empty.${view}`)} />
      ) : (
        <ul className="flex flex-col" aria-label={t(`sections.${view}`)}>
          {tasks.map((task) => (
            <li key={task.id} className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <TaskRow {...rowOf(task)} />
              </div>
              {view === "open" ? <TakeButton taskId={task.id} /> : null}
            </li>
          ))}
        </ul>
      )}
      <div>
        <Button href="/tasks/deleted" variant="ghost" size="sm" icon={Trash2}>
          {t("deletedLink")}
        </Button>
      </div>
    </TasksScreen>
  );
}
