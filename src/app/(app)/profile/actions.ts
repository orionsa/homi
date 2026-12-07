"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";

import { getSession } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { formErrorOf, type FormError } from "@/lib/form-errors";
import { isReleased } from "@/lib/release";
import { signInUrl } from "@/lib/safe-next";
import { leaveHouse, updateMyPreferences } from "@/modules/identity";

/**
 * Saves the member's language or theme (FR-012; AC-1.4, AC-1.9), then
 * redraws every page so the change shows at once. The identity module
 * checks the values; anything else in the form is refused.
 */
export async function savePreference(formData: FormData): Promise<void> {
  const user = await getSession();
  if (!user) redirect(signInUrl("/profile"));
  const input = Object.fromEntries(
    ["language", "theme"].flatMap((key) => {
      const value = formData.get(key);
      return value === null ? [] : [[key, value]];
    }),
  );
  await withUserTransaction(user, (tx) => updateMyPreferences(tx, input));
  revalidatePath("/", "layout");
}

export type LeaveState = { error: FormError } | null;

/**
 * Leaves the house after the member confirmed (spec 002, AC-3.9): removed
 * with the reason "left", then the create-or-join screen. The last admin
 * ("make another adult admin first") and the only member with a login
 * ("delete the house instead") are refused with a message.
 */
export async function leaveHouseAction(): Promise<LeaveState> {
  if (!(await isReleased("houses"))) notFound();
  const user = await getSession();
  if (!user) redirect(signInUrl("/profile"));
  try {
    await withUserTransaction(user, leaveHouse);
  } catch (error) {
    return { error: formErrorOf(error) };
  }
  revalidatePath("/", "layout");
  redirect("/no-house");
}
