"use server";

import { withUserTransaction } from "@/lib/db/transaction";
import { archiveTag, deleteTag, renameTag, restoreTag, unarchiveTag } from "@/modules/finance";

import type { MoneyFormError } from "../expenses/actions";
import { moneyAction, moneyErrorOf, afterMoneyChange } from "../money-server";

/** The tag screens' actions (spec 003, T021; contracts/routes.md `/money/tags…`). */

type Result = { error: MoneyFormError } | null;

export type RenameTagState = { error: MoneyFormError } | { done: true } | null;

/** Renames a tag (AC-6.5). */
export async function renameTagAction(
  _previous: RenameTagState,
  formData: FormData,
): Promise<RenameTagState> {
  const tagId = String(formData.get("tagId") ?? "");
  const user = await moneyAction(`/money/tags/${tagId}`);
  try {
    await withUserTransaction(user, (tx) =>
      renameTag(tx, tagId, String(formData.get("name") ?? "")),
    );
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return { done: true };
}

/** Archives or unarchives a tag (AC-6.6). */
export async function setTagArchivedAction(tagId: string, archived: boolean): Promise<Result> {
  const user = await moneyAction(`/money/tags/${tagId}`);
  try {
    await withUserTransaction(user, (tx) =>
      archived ? archiveTag(tx, tagId) : unarchiveTag(tx, tagId),
    );
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return null;
}

/** Deletes a tag that's on no expense (AC-6.7); "Undo" calls restoreTagAction. */
export async function deleteTagAction(tagId: string): Promise<Result> {
  const user = await moneyAction(`/money/tags/${tagId}`);
  try {
    await withUserTransaction(user, (tx) => deleteTag(tx, tagId));
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return null;
}

export async function restoreTagAction(tagId: string): Promise<Result> {
  const user = await moneyAction("/money/settings/deleted");
  try {
    await withUserTransaction(user, (tx) => restoreTag(tx, tagId));
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return null;
}
