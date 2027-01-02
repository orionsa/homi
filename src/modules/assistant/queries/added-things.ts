import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";
import { localDayAndTime } from "@/lib/zoned-time";
import { getExpense, isFinanceError, listCategories } from "@/modules/finance";
import type { CurrentMember } from "@/modules/identity";
import { getItems } from "@/modules/shopping";
import { getTask, isTaskError } from "@/modules/tasks";

import type { AddedItem, AddedThing } from "../rules/answer";
import type { HouseNames } from "../rules/house-names";
import { wordsIn } from "../rules/words";

export type Result = {
  kind: "task" | "expense" | "item_added" | "item_quantity" | "item_unchanged";
  recordId: string;
  /** The database's own text of the moment, which is finer than a Date. */
  savedAt: string;
  previousQuantity: string | null;
};

/** What a message added, in the order of the answer. */
export async function readResults(tx: Transaction, messageId: string): Promise<Result[]> {
  const rows = await tx
    .selectFrom("assistant.message_results")
    .select(["kind", "record_id", "previous_quantity"])
    .select(sql<string>`saved_at::text`.as("saved_at"))
    .where("message_id", "=", messageId)
    .orderBy("position")
    .execute();
  return rows.map((row) => ({
    kind: row.kind as Result["kind"],
    recordId: row.record_id,
    savedAt: row.saved_at,
    previousQuantity: row.previous_quantity,
  }));
}

/**
 * The records themselves, read back from Homi (research R6): the answer is
 * written from these. One that was deleted since is left out.
 */
export async function readThings(
  tx: Transaction,
  { member, house }: CurrentMember,
  names: HouseNames,
  results: Result[],
): Promise<AddedThing[]> {
  const t = wordsIn(member.language);
  const things: AddedThing[] = [];
  const items = new Map(
    (
      await getItems(
        tx,
        results.flatMap(({ kind, recordId }) => (kind.startsWith("item_") ? [recordId] : [])),
      )
    ).map((item) => [item.id, item]),
  );

  for (const { kind, recordId } of results) {
    if (kind === "task") {
      const task = await orGone(() => getTask(tx, recordId), isTaskError);
      if (!task) continue;
      const at = task.startsAt ? localDayAndTime(task.startsAt, house.timeZone) : null;
      things.push({
        kind: "task",
        id: task.id,
        title: task.title,
        day: at?.day ?? task.dueOn,
        time: at?.time ?? null,
        assignee: task.assignee && {
          name: task.assignee.name,
          isWriter: task.assignee.id === member.id,
          isWaiting: task.status === "waiting",
        },
        forWhom: task.forWhom.map(({ name }) => name),
      });
    } else if (kind === "expense") {
      const expense = await orGone(() => getExpense(tx, recordId), isFinanceError);
      if (!expense) continue;
      // A category can be hidden and still be the expense's.
      const category = (await listCategories(tx, { includeHidden: true })).find(
        ({ id }) => id === expense.categoryId,
      );
      things.push({
        kind: "expense",
        id: expense.id,
        amount: expense.amount,
        category: category?.name ?? t(`financeCategories.${category?.defaultKey ?? "other"}`),
        isMust: expense.isMust,
        payer: { name: expense.payer?.name ?? "", isWriter: expense.paidBy === member.id },
        paidOn: expense.paidOn,
        store: expense.store?.name ?? null,
        description: expense.description,
      });
    } else {
      const item = items.get(recordId);
      if (!item || item.deleted) continue;
      let list = things.find((each) => each.kind === "items" && each.listId === item.listId);
      if (list?.kind !== "items") {
        list = {
          kind: "items",
          listId: item.listId,
          list: names.lists.find(({ id }) => id === item.listId)?.name ?? t("shopping.title"),
          added: [],
          updated: [],
          unchanged: [],
        };
        things.push(list);
      }
      list[HOW[kind]].push({ name: item.name, quantity: item.quantity } satisfies AddedItem);
    }
  }
  return things;
}

const HOW = {
  item_added: "added",
  item_quantity: "updated",
  item_unchanged: "unchanged",
} as const;

/** The record, or null when the module says it isn't there any more. */
async function orGone<T>(
  read: () => Promise<T>,
  isRefusal: (error: unknown) => boolean,
): Promise<T | null> {
  try {
    return await read();
  } catch (error) {
    if (isRefusal(error)) return null;
    throw error;
  }
}
