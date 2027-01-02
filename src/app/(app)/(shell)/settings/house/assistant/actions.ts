"use server";

import { revalidatePath } from "next/cache";

import { withUserTransaction } from "@/lib/db/transaction";
import { isAssistantError, setAssistant } from "@/modules/assistant";

import { assistantAction, currentSetup } from "../../../assistant-server";

const PATH = "/settings/house/assistant";

/**
 * Turns the assistant on or off for the house (spec 016, AC-1.1, AC-5.5):
 * admins only, checked by the module and the database. Turning it off works
 * even where the bot isn't set up.
 */
export async function setAssistantAction(
  on: boolean,
): Promise<{ error: "not-admin" | "not-set-up" } | null> {
  const user = await assistantAction(PATH);
  if (on === true && !currentSetup()) return { error: "not-set-up" };
  try {
    await withUserTransaction(user, (tx) => setAssistant(tx, { on }));
  } catch (error) {
    if (isAssistantError(error)) return { error: "not-admin" };
    throw error;
  }
  revalidatePath(PATH);
  return null;
}
