import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { TaskError } from "../errors";
import { nextStatus } from "../rules/status";
import { answerTaskSchema, idSchema } from "../schemas";
import { notifyAnswered, withdrawAsking, withdrawReminders } from "../notify";
import { acceptSeries } from "../series";
import { assertSeen, lockTask } from "./task-store";

/**
 * Accept or Decline, by the adult a task is waiting for (spec 007, AC-2.3,
 * AC-2.4, AC-2.7):
 *
 * - accept: Accepted, in their "My tasks";
 * - decline, with an optional reason: back to the open pool with no
 *   assignee, showing "Declined by <name>" and the reason until someone
 *   takes or assigns it (AC-2.5).
 *
 * Accepting an occurrence of a repeating task accepts the whole series for
 * that adult: all their Waiting occurrences, and later ones, start Accepted
 * (AC-9.3). Declining declines only that occurrence.
 *
 * Only the assignee may answer (`not-assignee`). If the task changed since
 * the person saw it (taken back, reassigned to the asker, done), they are
 * told (`changed`, research R3).
 */
export async function answerTask(tx: Transaction, id: string, input: unknown): Promise<void> {
  const { member, house } = await requireMember(tx);
  const taskId = idSchema.parse(id);
  const { answer, reason, seenStatus } = answerTaskSchema.parse(input);
  const task = await lockTask(tx, house.id, taskId);
  assertSeen(task, seenStatus);
  if (task.assigneeId !== member.id) throw new TaskError("not-assignee");
  const next = nextStatus(task.status, answer);
  if (next === null) throw new TaskError("invalid");
  const { title, assigned_by: askedBy } = await tx
    .selectFrom("tasks.tasks")
    .select(["title", "assigned_by"])
    .where("id", "=", taskId)
    .executeTakeFirstOrThrow();
  // Accepting a repeating task accepts all the person's waiting turns:
  // whichever of them they were asked about, that ask no longer applies.
  const answered =
    answer === "accept" && task.seriesId
      ? (
          await tx
            .selectFrom("tasks.tasks")
            .select("id")
            .where("house_id", "=", house.id)
            .where("series_id", "=", task.seriesId)
            .where("assignee_id", "=", member.id)
            .where("status", "=", "waiting")
            .execute()
        ).map((row) => row.id)
      : [taskId];

  await tx
    .updateTable("tasks.tasks")
    .set(
      answer === "accept"
        ? { status: next }
        : {
            status: next,
            assignee_id: null,
            assigned_by: null,
            declined_by: member.id,
            decline_reason: reason ?? null,
          },
    )
    .where("id", "=", taskId)
    .execute();
  if (answer === "accept" && task.seriesId) {
    await acceptSeries(tx, house.id, task.seriesId, member.id);
  }
  // Spec 008: the ask is answered (R5), and whoever asked hears it (AC-3.2).
  await withdrawAsking(tx, answered);
  // Declined: it's open again, so a reminder waiting for them no longer applies (AC-4.7).
  if (answer === "decline") await withdrawReminders(tx, { type: "task", ids: answered });
  await notifyAnswered(
    tx,
    house.id,
    { id: taskId, title, askedBy },
    member.id,
    answer === "accept" ? "accepted" : "declined",
    answer === "decline" ? (reason ?? null) : null,
  );
}
