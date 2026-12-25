import { todayIn, type Day } from "@/lib/months";
import { localDayAndTime } from "@/lib/zoned-time";
import { daysOfWeek, weekStartOf, type TaskSummary } from "@/modules/tasks";

export type WeekSummary = {
  /** How many tasks are due this week. */
  count: number;
  /** How many of them today. */
  today: number;
  /** Sunday to Saturday. */
  days: { count: number; current: boolean }[];
};

/**
 * The summary card on "My tasks" (spec 012, AC-3.2, AC-3.6; contracts/
 * summary-cards.md "Tasks"): how many of the tasks the page lists are due in
 * the current week, Sunday to Saturday in the house's time zone. A to-do
 * counts on its due date and an appointment on the day it starts. A task on
 * both lists counts once. Null when nothing is due this week.
 */
export function weekSummary(
  tasks: readonly Pick<TaskSummary, "id" | "dueOn" | "startsAt">[],
  now: Date,
  timeZone: string,
): WeekSummary | null {
  const today = todayIn(timeZone, now);
  const dayOf = new Map<string, Day | null>(
    tasks.map((task) => [
      task.id,
      task.startsAt ? localDayAndTime(task.startsAt, timeZone).day : task.dueOn,
    ]),
  );
  const due = [...dayOf.values()];
  const days = daysOfWeek(weekStartOf(today)).map((day) => ({
    count: due.filter((each) => each === day).length,
    current: day === today,
  }));
  const count = days.reduce((sum, day) => sum + day.count, 0);
  if (count === 0) return null;
  return { count, today: days.find((day) => day.current)!.count, days };
}
