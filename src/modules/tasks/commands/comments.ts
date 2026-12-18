import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";

import { notifyComment } from "../notify";
import { requireMember } from "../current";
import { TaskError } from "../errors";
import { commentBodySchema, idSchema } from "../schemas";
import { lockTask } from "./task-store";

/**
 * Comments on a task (spec 007, AC-7.1, AC-7.2; research R8). Any member of
 * the house comments on any of its tasks; only the author edits or deletes
 * their comment. That's checked here and again by the database's policy
 * (migration 0017), on top of the house rule. Deleting is a soft delete: the
 * row stays for the audit log, with no "Undo" (research R8).
 */

const commentInputSchema = z.object({ body: commentBodySchema });

/** Adds a comment by the caller to one of the house's tasks; returns its id. */
export async function addComment(tx: Transaction, taskId: string, input: unknown): Promise<string> {
  const { member, house } = await requireMember(tx);
  const id = idSchema.parse(taskId);
  const { body } = commentInputSchema.parse(input);
  await lockTask(tx, house.id, id);
  const row = await tx
    .insertInto("tasks.comments")
    .values({ house_id: house.id, task_id: id, author_id: member.id, body })
    .returning("id")
    .executeTakeFirstOrThrow();
  // Spec 008 (AC-3.4): the assignee and whoever created the task hear of it.
  const task = await tx
    .selectFrom("tasks.tasks")
    .select(["title", "assignee_id", "created_by"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  await notifyComment(
    tx,
    house.id,
    { id, title: task.title, assigneeId: task.assignee_id, createdBy: task.created_by },
    member.id,
    body,
  );
  return row.id;
}

/** Changes the caller's own comment and marks it edited (AC-7.2). The same text changes nothing. */
export async function updateComment(tx: Transaction, id: string, input: unknown): Promise<void> {
  const comment = await ownComment(tx, id);
  const { body } = commentInputSchema.parse(input);
  if (body === comment.body) return;
  await tx
    .updateTable("tasks.comments")
    .set({ body, edited_at: sql`now()` })
    .where("id", "=", comment.id)
    .execute();
}

/** Deletes the caller's own comment (AC-7.2). */
export async function deleteComment(tx: Transaction, id: string): Promise<void> {
  const comment = await ownComment(tx, id);
  await tx
    .updateTable("tasks.comments")
    .set({ deleted_at: sql`now()` })
    .where("id", "=", comment.id)
    .execute();
}

/**
 * The comment, if it's on a task of the caller's house that isn't deleted
 * (`not-found` otherwise) and the caller wrote it (`not-author`).
 *
 * A plain read, not `for update`: row-level security applies the author-only
 * update policy to a locking read, so someone else's comment would look
 * missing instead of "not yours". Only its author changes it, so there's no
 * one to race with.
 */
async function ownComment(tx: Transaction, id: string): Promise<{ id: string; body: string }> {
  const { member, house } = await requireMember(tx);
  const commentId = idSchema.parse(id);
  const row = await tx
    .selectFrom("tasks.comments as comment")
    .innerJoin("tasks.tasks as task", "task.id", "comment.task_id")
    .select(["comment.id", "comment.body", "comment.author_id"])
    .where("comment.id", "=", commentId)
    .where("comment.house_id", "=", house.id)
    .where("comment.deleted_at", "is", null)
    .where("task.deleted_at", "is", null)
    .executeTakeFirst();
  if (!row) throw new TaskError("not-found");
  if (row.author_id !== member.id) throw new TaskError("not-author");
  return { id: row.id, body: row.body };
}
