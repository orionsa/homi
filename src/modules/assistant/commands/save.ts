import type { Transaction } from "@/lib/db/transaction";
import { createExpense, isFinanceError } from "@/modules/finance";
import { addItems, isShoppingError, listLists, ShoppingError } from "@/modules/shopping";
import { createTask, isTaskError } from "@/modules/tasks";
import { ZodError } from "zod";

import type { Draft, ExpenseDraft, ItemsDraft, TaskDraft } from "../schemas";

type Result = {
  kind: "task" | "expense" | "item_added" | "item_quantity" | "item_unchanged";
  recordId: string;
  previousQuantity?: string | null;
};

/**
 * Adds what a message asked for, as if the writer had used Homi's own forms
 * (spec 016, AC-2.1 to AC-2.8): through the same functions, with the same rules
 * and permissions. All in the caller's transaction, so all of it is saved or
 * none (AC-2.7), together with a record of each for the answer and Undo.
 */
export async function saveDrafts(
  tx: Transaction,
  houseId: string,
  messageId: string,
  drafts: Draft[],
): Promise<void> {
  const results: Result[] = [];
  for (const draft of drafts) {
    switch (draft.kind) {
      case "task":
        results.push({ kind: "task", recordId: await saveTask(tx, draft) });
        break;
      case "expense":
        results.push({ kind: "expense", recordId: await saveExpense(tx, draft) });
        break;
      case "items":
        results.push(...(await saveItems(tx, draft)));
        break;
    }
  }
  if (results.length === 0) return;
  await tx
    .insertInto("assistant.message_results")
    .values(
      results.map(({ kind, recordId, previousQuantity }, position) => ({
        house_id: houseId,
        message_id: messageId,
        position,
        kind,
        record_id: recordId,
        previous_quantity: previousQuantity ?? null,
      })),
    )
    .execute();
}

function saveTask(tx: Transaction, { title, day, time, assigneeId, forWhom }: TaskDraft) {
  const shared = { title, assigneeId, forWhom };
  return createTask(
    tx,
    day !== null && time !== null
      ? { type: "appointment", ...shared, date: day, startTime: time }
      : { type: "todo", ...shared, dueOn: day },
  );
}

function saveExpense(tx: Transaction, draft: ExpenseDraft) {
  return createExpense(tx, {
    // Both are asked about first (rules/plan.ts): without them it's refused here.
    amount: draft.amount!,
    categoryId: draft.categoryId!,
    isMust: draft.isMust,
    paidOn: draft.paidOn,
    paidBy: draft.paidBy,
    storeId: draft.storeId,
    description: draft.description ?? "",
  });
}

async function saveItems(tx: Transaction, { listId, lines }: ItemsDraft): Promise<Result[]> {
  const list = (await listLists(tx)).find(({ id }) => id === listId);
  // Finished or deleted since the message was read.
  if (!list?.currentTripId) throw new ShoppingError("not-current");
  const { added, updated, unchanged } = await addItems(tx, { tripId: list.currentTripId, lines });
  return [
    ...added.map(({ id }) => ({ kind: "item_added" as const, recordId: id })),
    ...updated.map(({ id, previousQuantity }) => ({
      kind: "item_quantity" as const,
      recordId: id,
      previousQuantity,
    })),
    ...unchanged.map(({ id }) => ({ kind: "item_unchanged" as const, recordId: id })),
  ];
}

/** Homi's own rules said no (AC-6.2): nothing was saved. Anything else is a fault. */
export const isRefusal = (error: unknown): boolean =>
  isTaskError(error) ||
  isFinanceError(error) ||
  isShoppingError(error) ||
  error instanceof ZodError;
