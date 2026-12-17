import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import { zonedMoment } from "@/lib/zoned-time";
import { listAdults, listHousesForJobs } from "@/modules/identity";
import { enqueue } from "@/modules/notifications";

import { addDays } from "../rules/calendar-layout";

/** How far ahead an open task is "due soon" (AC-3.3). */
export const UNASSIGNED_SOON_HOURS = 48;
/** A to-do's date counts from this time on the house's clocks, as reminders do (research R9). */
export const TODO_TIME = "09:00";

/**
 * "Nobody has taken" (spec 008, AC-3.3; research R9, R11), for the hourly
 * `tasks-unassigned-soon` job: every Open task due within the next 2 days,
 * in every house, is told to every adult once, with "I'll take it":
 *
 * - an appointment starting within 48 hours;
 * - a to-do due today, tomorrow or the day after, its date counted from
 *   09:00 house time (so a to-do due the day after tomorrow is told from
 *   09:00 today).
 *
 * Once per task (`task:<id>:unassigned-soon`): running again adds nothing. A
 * task taken, assigned or cancelled first isn't Open, so it sends nothing.
 * Answers how many notifications were added.
 */
export async function alertUnassignedSoon(
  tx: Transaction,
  now: Date = new Date(),
): Promise<number> {
  const until = new Date(now.getTime() + UNASSIGNED_SOON_HOURS * 3_600_000);
  let added = 0;
  for (const house of await listHousesForJobs(tx)) {
    const today = todayIn(house.timeZone, now);
    const { rows } = await sql<{
      id: string;
      title: string;
      type: "todo" | "appointment";
      due_on: string | null;
      starts_at: Date | null;
    }>`
      select id, title, type, due_on::text as due_on, starts_at
      from tasks.tasks
      where house_id = ${house.id} and status = 'open' and deleted_at is null
        and (
          (type = 'appointment' and starts_at > ${now} and starts_at <= ${until})
          or (type = 'todo' and due_on between ${today}::date and ${addDays(today, 2)}::date)
        )
      order by id
    `.execute(tx);
    const soon = rows.filter(
      (row) =>
        row.type === "appointment" || zonedMoment(row.due_on!, TODO_TIME, house.timeZone) <= until,
    );
    if (soon.length === 0) continue;
    const adults = await listAdults(tx, house.id);
    for (const task of soon) {
      added += await enqueue(
        tx,
        {
          houseId: house.id,
          recipients: adults,
          actorMemberId: null,
          type: "task_unassigned_soon",
          subject: { type: "task", id: task.id },
          params: {
            title: task.title,
            ...(task.type === "appointment"
              ? { at: task.starts_at!.toISOString() }
              : { on: task.due_on }),
          },
          link: `/tasks/${task.id}`,
          actions: ["take"],
          dedupeKey: `task:${task.id}:unassigned-soon`,
        },
        now,
      );
    }
  }
  return added;
}
