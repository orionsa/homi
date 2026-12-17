import { getTranslations } from "next-intl/server";
import { ZodError } from "zod";

import { withUserTransaction, type Transaction } from "@/lib/db/transaction";
import { safeNext } from "@/lib/safe-next";
import { isReleased } from "@/lib/release";
import { getEvent, getHouseDefaults, isTaskError } from "@/modules/tasks";

import { taskFormData } from "../form-data";
import { TaskForm } from "../TaskForm";
import { tasksPage } from "../tasks-server";
import { TasksScreen } from "../TasksScreen";

/**
 * Quick add for a task (spec 007, AC-1.1, AC-1.5; contracts/routes.md
 * `/tasks/new`): reached from "+ Task" and from Tasks; afterwards back where
 * the person came from (`?back=`, same-site paths only). From an event's page
 * (`?event=`), the task is linked to that event (AC-6.3); an unknown or
 * deleted event is ignored.
 */
export default async function NewTaskPage({
  searchParams,
}: {
  searchParams: Promise<{
    back?: string | string[];
    type?: string | string[];
    event?: string | string[];
  }>;
}) {
  const { user, member } = await tasksPage();
  const { back: backParam, type, event: eventParam } = await searchParams;
  const back = safeNext(typeof backParam === "string" ? backParam : undefined, "/tasks");
  const t = await getTranslations("tasks.form");
  const { data, event, defaults } = await withUserTransaction(user, async (tx) => ({
    data: await taskFormData(tx, member, t("me")),
    event: typeof eventParam === "string" ? await eventOf(tx, eventParam) : undefined,
    // Spec 008 (AC-4.5): a new task's reminder starts from the house's default.
    defaults: await getHouseDefaults(tx),
  }));
  return (
    <TasksScreen title={t("newTitle")} back={back} form>
      <TaskForm
        {...data}
        back={back}
        event={event}
        reminders={await isReleased("notifications")}
        values={{
          type: type === "appointment" ? "appointment" : "todo",
          title: "",
          dueOn: "",
          date: "",
          startTime: "",
          endTime: "",
          location: "",
          assigneeId: "",
          description: "",
          forWhom: [],
          reminder: defaults.taskReminder,
        }}
      />
    </TasksScreen>
  );
}

/** The event a task is added from, if it's one of the house's and not deleted. */
async function eventOf(
  tx: Transaction,
  id: string,
): Promise<{ id: string; title: string } | undefined> {
  try {
    const event = await getEvent(tx, id);
    return { id: event.id, title: event.title };
  } catch (error) {
    // Not one of the house's events (or not an id at all): an ordinary task.
    if (isTaskError(error) && error.code === "not-found") return undefined;
    if (error instanceof ZodError) return undefined;
    throw error;
  }
}
