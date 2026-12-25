import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { getDesign } from "@/lib/look";
import { listMembers } from "@/modules/identity";
import {
  DONE_PAGE_SIZE,
  listTasks,
  listWaitingForMe,
  TASK_VIEWS,
  taskFiltersSchema,
  type TaskView,
  VIEW_STATUSES,
} from "@/modules/tasks";
import { Button, EmptyState, ListChecks, ListSection, RowList, TaskRow, Trash2 } from "@/ui";

import { TasksSummary } from "../summary/TasksSummary";
import { AnswerButtons } from "./AnswerButtons";
import { TakeButton } from "./TakeButton";
import { TaskFilters } from "./TaskFilters";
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
 * - "All tasks": every task not done or cancelled (AC-4.1);
 * - "Done": done and cancelled tasks, newest first, 50 at a time with
 *   "Older tasks" (AC-1.6, AC-1.8).
 *
 * "All tasks" and "Done" have filters in the address
 * (`?assignee=&for=&status=&type=`) and "Clear filters" (AC-4.3).
 *
 * Each row shows when it's due, who has it or "Open", who it's for and
 * "Overdue" (AC-1.11). "Deleted tasks" is at the end (AC-1.10). Adding a
 * task is the frame's "+".
 *
 * Spec 012 (AC-3.1): in the new look "My tasks" opens with how many of the
 * listed tasks are due this week.
 */
export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, house } = await tasksPage();
  const params = await searchParams;
  const view: TaskView = TASK_VIEWS.find((each) => each === params.view) ?? "mine";
  const filterable = view === "all" || view === "done";
  const filters = filterable ? taskFiltersSchema.parse(params) : {};
  const withSummary = view === "mine" && (await getDesign()).kind === "look";
  const filtered = Boolean(filters.assignee || filters.for || filters.status || filters.type);
  const t = await getTranslations("tasks");
  const { tasks, waiting, members } = await withUserTransaction(user, async (tx) => ({
    tasks: await listTasks(tx, view, filters),
    waiting: view === "mine" ? await listWaitingForMe(tx) : [],
    members: await listMembers(tx),
  }));
  const rowOf = await taskRowMaker(members, house.timeZone);
  const people = peopleNames(members);
  // "Done" a page at a time: a full page may have older ones after it.
  const last = tasks.at(-1);
  const olderHref =
    view === "done" && last && tasks.length === DONE_PAGE_SIZE
      ? `/tasks?${new URLSearchParams({
          view,
          ...(filters.assignee ? { assignee: filters.assignee } : {}),
          ...(filters.for ? { for: filters.for } : {}),
          ...(filters.status ? { status: filters.status } : {}),
          ...(filters.type ? { type: filters.type } : {}),
          before: last.id,
        })}`
      : null;
  const emptyTitle = filtered
    ? t("filters.noMatch")
    : filters.before
      ? t("noOlder")
      : t(`empty.${view}`);

  return (
    <TasksScreen title={t("title")} section={view}>
      {filterable ? (
        <TaskFilters
          // A new address (Back and Forward included) starts from its own filters.
          key={JSON.stringify(filters)}
          view={view}
          values={filters}
          assignees={members
            .filter((member) => member.hasLogin && member.role !== "kid")
            .map((member) => ({ value: member.id, label: member.displayName }))}
          members={members.map((member) => ({ value: member.id, label: member.displayName }))}
          statuses={VIEW_STATUSES[view].map((status) => ({
            value: status,
            label: t(`status.${status}`),
          }))}
        />
      ) : null}
      {withSummary ? (
        <TasksSummary tasks={[...waiting, ...tasks]} timeZone={house.timeZone} />
      ) : null}
      {waiting.length > 0 ? (
        <ListSection title={t("waitingTitle")} id="waiting-for-me" loose>
          <RowList label={t("waitingTitle")} lines="under" cards>
            {waiting.map((task) => (
              <li key={task.id} className="flex flex-col gap-1 look:gap-3">
                <TaskRow {...rowOf(task)} />
                <AnswerButtons taskId={task.id} people={people} />
              </li>
            ))}
          </RowList>
        </ListSection>
      ) : null}
      {tasks.length === 0 ? (
        waiting.length > 0 ? null : (
          <EmptyState icon={ListChecks} title={emptyTitle} />
        )
      ) : (
        <ListSection>
          <RowList lines={false} label={t(`sections.${view}`)}>
            {tasks.map((task) => (
              <li key={task.id} className="flex items-center gap-2 look:flex-wrap look:justify-end">
                <div className="min-w-0 flex-1 look:basis-64">
                  <TaskRow {...rowOf(task)} />
                </div>
                {view === "open" ? <TakeButton taskId={task.id} people={people} /> : null}
              </li>
            ))}
          </RowList>
        </ListSection>
      )}
      {olderHref ? (
        <div>
          <Button href={olderHref} variant="secondary">
            {t("older")}
          </Button>
        </div>
      ) : null}
      <div>
        <Button href="/tasks/deleted" variant="ghost" size="sm" icon={Trash2}>
          {t("deletedLink")}
        </Button>
      </div>
    </TasksScreen>
  );
}
