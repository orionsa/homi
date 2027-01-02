import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { deleteExpense, isExpenseUntouched } from "@/modules/finance";
import type { CurrentMember } from "@/modules/identity";
import { isItemUntouched, removeItem, restoreQuantity } from "@/modules/shopping";
import { deleteTask, isTaskUntouched } from "@/modules/tasks";

import { readResults, readThings, type Result } from "../queries/added-things";
import type { AddedThing } from "../rules/answer";
import type { HouseNames } from "../rules/house-names";

export type Undone =
  | {
      result: "undone";
      stayed: AddedThing[];
      deletedSince: boolean;
      answerMessageId: number | null;
    }
  | { result: "already" | "too-late" | "not-found" };

/**
 * Undoes what one message added (spec 016, AC-4.1 to AC-4.3), with the ordinary
 * delete functions, so everything is kept and can be restored. What was changed
 * or used since stays. Once, and for 24 hours.
 */
export async function undoMessage(
  tx: Transaction,
  current: CurrentMember,
  names: HouseNames,
  messageId: string,
): Promise<Undone> {
  const message = await tx
    .selectFrom("assistant.messages")
    .select(["id", "undone_at", "answer_message_id"])
    .select(sql<boolean>`created_at <= now() - interval '24 hours'`.as("is_old"))
    .where("id", "=", messageId)
    // Row Level Security says the same; a button is never trusted.
    .where("member_id", "=", current.member.id)
    .forUpdate()
    .executeTakeFirst();
  if (!message) return { result: "not-found" };
  if (message.undone_at) return { result: "already" };
  if (message.is_old) return { result: "too-late" };

  const stayed: Result[] = [];
  // Last first, as they were added.
  for (const result of (await readResults(tx, messageId)).reverse()) {
    if (result.kind === "item_unchanged") continue;
    if (!(await undoResult(tx, result))) stayed.unshift(result);
  }
  await tx
    .updateTable("assistant.messages")
    .set({ undone_at: sql<Date>`now()` })
    .where("id", "=", messageId)
    .execute();

  const things = await readThings(tx, current, names, stayed);
  const shown = things.reduce(
    (sum, thing) => sum + (thing.kind === "items" ? thing.added.length + thing.updated.length : 1),
    0,
  );
  return {
    result: "undone",
    stayed: things,
    deletedSince: shown < stayed.length,
    answerMessageId: message.answer_message_id === null ? null : Number(message.answer_message_id),
  };
}

/** Whether it was undone; false for something that was changed or used since (AC-4.2). */
async function undoResult(
  tx: Transaction,
  { kind, recordId, savedAt, previousQuantity }: Result,
): Promise<boolean> {
  switch (kind) {
    case "task":
      if (!(await isTaskUntouched(tx, recordId, savedAt))) return false;
      await deleteTask(tx, recordId);
      return true;
    case "expense":
      if (!(await isExpenseUntouched(tx, recordId, savedAt))) return false;
      await deleteExpense(tx, recordId);
      return true;
    case "item_added":
      if (!(await isItemUntouched(tx, recordId, savedAt))) return false;
      await removeItem(tx, recordId);
      return true;
    case "item_quantity":
      if (!(await isItemUntouched(tx, recordId, savedAt))) return false;
      await restoreQuantity(tx, recordId, previousQuantity);
      return true;
    case "item_unchanged":
      return true;
  }
}
