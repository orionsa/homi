import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { TaskError } from "../errors";
import { houseDefaultsSchema } from "../schemas";

/**
 * Sets the house's reminder defaults (spec 008, AC-4.5), by an adult: they
 * apply to tasks and events added afterwards; existing ones keep their own.
 * The house's one row is made the first time.
 */
export async function setHouseDefaults(tx: Transaction, input: unknown): Promise<void> {
  const { member, house } = await requireMember(tx);
  if (member.role === "kid") throw new TaskError("not-allowed");
  const defaults = houseDefaultsSchema.parse(input);
  await tx
    .insertInto("tasks.house_defaults")
    .values({
      house_id: house.id,
      task_reminder: defaults.taskReminder,
      event_reminder: defaults.eventReminder,
    })
    .onConflict((conflict) =>
      conflict
        .column("house_id")
        .where("deleted_at", "is", null)
        .doUpdateSet({
          task_reminder: sql`excluded.task_reminder`,
          event_reminder: sql`excluded.event_reminder`,
        }),
    )
    .execute();
}
