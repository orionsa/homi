import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";

import { requireMember } from "../current";
import { eventListSchema } from "../schemas";
import {
  eventLastDay,
  eventStart,
  selectEventColumns,
  toEventSummaries,
  type EventSummary,
} from "./event-rows";

/** How many past events show (the list has no paging yet). */
export const PAST_EVENTS_LIMIT = 100;

/**
 * A safety cap on upcoming events. A house has far fewer (the spec's edge
 * case is 500 tasks), so in practice every upcoming event is shown.
 */
export const UPCOMING_EVENTS_LIMIT = 500;

/**
 * The house's events (spec 007, AC-6.5; contracts/routes.md `/events`):
 * upcoming ones, those ending today or later in the house's time zone,
 * soonest first; or past ones, newest first. Deleted events are in neither.
 */
export async function listEvents(tx: Transaction, input: unknown = {}): Promise<EventSummary[]> {
  const { house } = await requireMember(tx);
  const { past } = eventListSchema.parse(input);
  const today = todayIn(house.timeZone);
  const rows = await selectEventColumns(tx.selectFrom("tasks.events"))
    .where("tasks.events.house_id", "=", house.id)
    .where("tasks.events.deleted_at", "is", null)
    .where(
      past
        ? sql<boolean>`${eventLastDay(house.timeZone)} < ${today}::date`
        : sql<boolean>`${eventLastDay(house.timeZone)} >= ${today}::date`,
    )
    .orderBy(eventStart(house.timeZone), past ? "desc" : "asc")
    .orderBy("tasks.events.created_at", "desc")
    .orderBy("tasks.events.id")
    .limit(past ? PAST_EVENTS_LIMIT : UPCOMING_EVENTS_LIMIT)
    .execute();
  return toEventSummaries(tx, rows);
}
