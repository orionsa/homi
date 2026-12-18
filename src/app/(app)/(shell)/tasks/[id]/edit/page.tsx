import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { isReleased } from "@/lib/release";
import { getTask, isTaskError, localDayAndTime } from "@/modules/tasks";

import { taskFormData } from "../../form-data";
import { choiceFromRule } from "../../repeat-form";
import { TaskForm } from "../../TaskForm";
import { tasksPage } from "../../tasks-server";
import { TasksScreen } from "../../TasksScreen";

/** Editing a task (spec 007, AC-1.9; contracts/routes.md `/tasks/[id]/edit`): back to the task afterwards. */
export default async function EditTaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, member, house } = await tasksPage();
  const { id } = await params;
  const t = await getTranslations("tasks.form");
  const loaded = await withUserTransaction(user, async (tx) => {
    try {
      return { task: await getTask(tx, id), data: await taskFormData(tx, member, t("me")) };
    } catch (error) {
      if (isTaskError(error) && error.code === "not-found") return null;
      throw error;
    }
  });
  if (!loaded) notFound();
  const { task, data } = loaded;
  const start = task.startsAt ? localDayAndTime(task.startsAt, house.timeZone) : null;
  const end = task.endsAt ? localDayAndTime(task.endsAt, house.timeZone) : null;
  // The task's own assignee stays offered, so saving other changes never changes them.
  const assignees =
    task.assignee && !data.assignees.some((person) => person.id === task.assignee!.id)
      ? [...data.assignees, { id: task.assignee.id, name: task.assignee.name }]
      : data.assignees;
  return (
    <TasksScreen title={t("editTitle")} back={`/tasks/${task.id}`} form>
      <TaskForm
        taskId={task.id}
        seenStatus={task.status}
        assignees={assignees}
        members={data.members}
        back={`/tasks/${task.id}`}
        detailsOpen
        reminders={await isReleased("notifications")}
        repeating={
          task.repeat
            ? {
                // "After N times" counts what's left, this one included, as "from now on" does.
                choice: choiceFromRule(task.repeat.rule, task.repeat.number),
                rotation: task.repeat.rotation.map((person) => person.id),
                occursOn: task.repeat.occursOn,
              }
            : undefined
        }
        values={{
          type: task.type,
          title: task.title,
          dueOn: task.dueOn ?? "",
          date: start?.day ?? "",
          startTime: start?.time ?? "",
          endTime: end?.time ?? "",
          location: task.location ?? "",
          assigneeId: task.assignee?.id ?? "",
          description: task.description ?? "",
          forWhom: task.forWhom.map((person) => person.id),
          reminder: task.reminder,
        }}
      />
    </TasksScreen>
  );
}
