import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import { zonedMoment } from "@/lib/zoned-time";

import { TODO_TIME, UNASSIGNED_SOON_HOURS } from "../commands/alertUnassignedSoon";
import { requireMember } from "../current";
import { addDays } from "../rules/calendar-layout";
import { selectTaskColumns, toSummaries, type TaskSummary } from "./task-rows";

/**
 * Today's open-pool section (spec 008, AC-8.4; research R13): Open tasks due
 * within the next 2 days, by the same rule as the "nobody has taken"
 * notification (AC-3.3): an appointment starting in the next 48 hours, or a
 * to-do whose date, at 09:00 on the house's clocks, is at most 48 hours away
 * (today's included, even after 09:00). Soonest first.
 */
export async function listOpenDueSoon(
  tx: Transaction,
  now: Date = new Date(),
): Promise<TaskSummary[]> {
  const { house } = await requireMember(tx);
  const zone = house.timeZone;
  const today = todayIn(zone, now);
  const until = new Date(now.getTime() + UNASSIGNED_SOON_HOURS * 3_600_000);
  const rows = await selectTaskColumns(tx.selectFrom("tasks.tasks"))
    .where("tasks.tasks.house_id", "=", house.id)
    .where("tasks.tasks.deleted_at", "is", null)
    .where("tasks.tasks.status", "=", "open")
    .where(
      sql<boolean>`(
        (tasks.tasks.type = 'appointment'
          and tasks.tasks.starts_at > ${now} and tasks.tasks.starts_at <= ${until})
        or (tasks.tasks.type = 'todo'
          and tasks.tasks.due_on between ${today}::date and ${addDays(today, 2)}::date))`,
    )
    .orderBy(
      sql`coalesce(tasks.tasks.starts_at, tasks.tasks.due_on::timestamp at time zone ${zone})`,
    )
    .orderBy("tasks.tasks.created_at")
    .orderBy("tasks.tasks.id")
    .execute();
  const soon = rows.filter(
    (row) => row.type === "appointment" || zonedMoment(row.due_on!, TODO_TIME, zone) <= until,
  );
  return toSummaries(tx, zone, soon, now);
}
