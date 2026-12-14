import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { listMembers } from "@/modules/identity";
import { listTasks, listWaitingForMe, TASK_VIEWS, type TaskView } from "@/modules/tasks";
import { Button, EmptyState, ListChecks, TaskRow, Text, Trash2 } from "@/ui";

import { AnswerButtons } from "./AnswerButtons";
import { TakeButton } from "./TakeButton";
import { peopleNames, taskRowMaker } from "./task-rows";
import { tasksPage } from "./tasks-server";
import { TasksScreen } from "./TasksScreen";

/**
 * Tasks (spec 007; contracts/routes.md `/tasks?view=`):
 *
 * - "My tasks" (the default) starts with "Waiting for my answer", each with
 *   Accept and Decline (AC-2.2), then the person's accepted tasks;
 * - "Open pool", where anyone can take a task with "I'll take it" (AC-1.2,
 *   AC-1.3), with "Declined by <name>" and the reason where one was
 *   declined (AC-2.5);
 * - "Done": done and cancelled tasks, newest first (AC-1.6, AC-1.8).
 *
 * Each row shows when it's due, who has it or "Open", who it's for and
 * "Overdue" (AC-1.11). "Deleted tasks" is at the end (AC-1.10). Adding a
 * task is the frame's "+".
 */
export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const { user, house } = await tasksPage();
  const params = await searchParams;
  const view: TaskView = TASK_VIEWS.find((each) => each === params.view) ?? "mine";
  const t = await getTranslations("tasks");
  const { tasks, waiting, members } = await withUserTransaction(user, async (tx) => ({
    tasks: await listTasks(tx, view),
    waiting: view === "mine" ? await listWaitingForMe(tx) : [],
    members: await listMembers(tx),
  }));
  const rowOf = await taskRowMaker(members, house.timeZone);
  const people = peopleNames(members);

  return (
    <TasksScreen title={t("title")} section={view}>
      {waiting.length > 0 ? (
        <section className="flex flex-col gap-2" aria-labelledby="waiting-for-me">
          <Text variant="subtitle" as="h2" id="waiting-for-me">
            {t("waitingTitle")}
          </Text>
          <ul className="flex flex-col gap-2" aria-label={t("waitingTitle")}>
            {waiting.map((task) => (
              <li key={task.id} className="flex flex-col gap-1 border-b border-border pb-2">
                <TaskRow {...rowOf(task)} />
                <AnswerButtons taskId={task.id} people={people} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {tasks.length === 0 ? (
        waiting.length > 0 ? null : (
          <EmptyState icon={ListChecks} title={t(`empty.${view}`)} />
        )
      ) : (
        <ul className="flex flex-col" aria-label={t(`sections.${view}`)}>
          {tasks.map((task) => (
            <li key={task.id} className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <TaskRow {...rowOf(task)} />
              </div>
              {view === "open" ? <TakeButton taskId={task.id} people={people} /> : null}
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
