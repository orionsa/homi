import { formatDay } from "@/lib/format";
import { localDayAndTime, type TaskSummary } from "@/modules/tasks";

/**
 * When a task is, as every screen shows it (spec 007, AC-3.2): a to-do's
 * due date as day/month/year; an appointment's date and its 24-hour times
 * on the house's clocks, "12/01/2027 · 16:00–16:30".
 */
export function taskWhen(
  task: Pick<TaskSummary, "type" | "dueOn" | "startsAt" | "endsAt">,
  timeZone: string,
): string | undefined {
  if (task.type === "todo") return task.dueOn ? formatDay(task.dueOn) : undefined;
  if (!task.startsAt) return undefined;
  const start = localDayAndTime(task.startsAt, timeZone);
  const end = task.endsAt ? localDayAndTime(task.endsAt, timeZone).time : null;
  return `${formatDay(start.day)} · ${end ? `${start.time}–${end}` : start.time}`;
}
