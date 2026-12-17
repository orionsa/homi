import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";

import { requireMember } from "../current";
import { addDays } from "../rules/calendar-layout";
import { eventStart, selectEventColumns, toEventSummaries, type EventSummary } from "./event-rows";

const daysSchema = z.number().int().min(1).max(31);

/**
 * Today's "Coming up" section (spec 008, AC-8.3; research R13): events whose
 * first day, on the house's clocks, is from tomorrow to `days` days after
 * today (today's are in "Today"). Soonest first; deleted events are left out.
 */
export async function listEventsComingUp(
  tx: Transaction,
  days: number,
  now: Date = new Date(),
): Promise<EventSummary[]> {
  const ahead = daysSchema.parse(days);
  const { house } = await requireMember(tx);
  const zone = house.timeZone;
  const today = todayIn(zone, now);
  const rows = await selectEventColumns(tx.selectFrom("tasks.events"))
    .where("tasks.events.house_id", "=", house.id)
    .where("tasks.events.deleted_at", "is", null)
    .where(
      sql<boolean>`coalesce(tasks.events.start_on, (tasks.events.starts_at at time zone ${zone})::date)
        between ${addDays(today, 1)}::date and ${addDays(today, ahead)}::date`,
    )
    .orderBy(eventStart(zone))
    .orderBy("tasks.events.created_at")
    .orderBy("tasks.events.id")
    .execute();
  return toEventSummaries(tx, rows);
}
