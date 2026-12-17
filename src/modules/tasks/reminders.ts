import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { withdrawReminders } from "./notify";
import { DEFAULT_REMINDER, remindAt, type Reminder } from "./rules/remind-at";
import type { HouseDefaults } from "./schemas";

/**
 * Reminders' times (spec 008, research R9): after any save that may move a
 * task's or event's date, time or reminder, the command calls one of these
 * with what it wrote, and `remind_at` follows.
 *
 * A reminder that moved to a time already passed is marked handled
 * (`reminded_for`), so saving never sends something late (AC-4.6). One that
 * didn't move keeps its state: editing a title just after its time doesn't
 * lose a reminder the job hasn't sent yet. Moving to a later time sends it
 * again then (AC-4.7).
 */

/** The house's defaults for new tasks and events, "1 day before" when it has none (AC-4.5). */
export async function houseDefaultsOf(tx: Transaction, houseId: string): Promise<HouseDefaults> {
  const row = await tx
    .selectFrom("tasks.house_defaults")
    .select(["task_reminder", "event_reminder"])
    .where("house_id", "=", houseId)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  return {
    taskReminder: (row?.task_reminder ?? DEFAULT_REMINDER) as HouseDefaults["taskReminder"],
    eventReminder: (row?.event_reminder ?? DEFAULT_REMINDER) as HouseDefaults["eventReminder"],
  };
}

/** Works out `remind_at` for these tasks from what they now hold. */
export async function refreshTaskReminders(
  tx: Transaction,
  timeZone: string,
  ids: readonly string[],
): Promise<void> {
  if (ids.length === 0) return;
  const rows = await tx
    .selectFrom("tasks.tasks")
    .select([
      "id",
      "reminder",
      sql<string | null>`due_on::text`.as("due_on"),
      "starts_at",
      "remind_at",
    ])
    .where("id", "in", ids)
    .execute();
  for (const row of rows) {
    const of = row.starts_at
      ? { startsAt: new Date(row.starts_at) }
      : row.due_on
        ? { day: row.due_on }
        : null;
    await write(
      tx,
      "tasks.tasks",
      row.id,
      row.remind_at,
      remindAt(of, row.reminder as Reminder, timeZone),
    );
  }
}

/** Works out `remind_at` for an event from what it now holds. */
export async function refreshEventReminder(
  tx: Transaction,
  timeZone: string,
  id: string,
): Promise<void> {
  const row = await tx
    .selectFrom("tasks.events")
    .select([
      "id",
      "reminder",
      sql<string | null>`start_on::text`.as("start_on"),
      "starts_at",
      "remind_at",
    ])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  const of = row.starts_at ? { startsAt: new Date(row.starts_at) } : { day: row.start_on! };
  await write(
    tx,
    "tasks.events",
    row.id,
    row.remind_at,
    remindAt(of, row.reminder as Reminder, timeZone),
  );
}

async function write(
  tx: Transaction,
  table: "tasks.tasks" | "tasks.events",
  id: string,
  was: Date | string | null,
  next: Date | null,
): Promise<void> {
  const before = was === null ? null : new Date(was).getTime();
  if ((next?.getTime() ?? null) === before) return;
  await tx
    .updateTable(table)
    .set({
      remind_at: next,
      // Moved to a time already passed: handled, never sent late.
      ...(next !== null && next.getTime() <= Date.now() ? { reminded_for: next } : {}),
    })
    .where("id", "=", id)
    .execute();
  // The reminder for the old time, if it's still waiting to go, no longer applies.
  await withdrawReminders(tx, { type: table === "tasks.tasks" ? "task" : "event", ids: [id] });
}
