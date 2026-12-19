"use server";

import { withUserTransaction } from "@/lib/db/transaction";
import { renameStore, setStoreHidden } from "@/modules/finance";

import type { MoneyFormError } from "../../expenses/actions";
import { moneyAction, moneyErrorOf, afterMoneyChange } from "../../money-server";

/** Store settings' actions (spec 003, T023; contracts/routes.md `/money/settings/stores`). */

export type StoreFormState = { error: MoneyFormError } | { done: true } | null;

/** Renames a store (AC-7.6). */
export async function renameStoreAction(
  _previous: StoreFormState,
  formData: FormData,
): Promise<StoreFormState> {
  const storeId = String(formData.get("storeId") ?? "");
  const user = await moneyAction("/money/settings/stores");
  try {
    await withUserTransaction(user, (tx) =>
      renameStore(tx, storeId, String(formData.get("name") ?? "")),
    );
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return { done: true };
}

/** Hides a store, or shows it again (AC-7.6). */
export async function setStoreHiddenAction(
  storeId: string,
  hidden: boolean,
): Promise<{ error: MoneyFormError } | null> {
  const user = await moneyAction("/money/settings/stores");
  try {
    await withUserTransaction(user, (tx) => setStoreHidden(tx, storeId, hidden));
  } catch (error) {
    return { error: moneyErrorOf(error) };
  }
  await afterMoneyChange();
  return null;
}
