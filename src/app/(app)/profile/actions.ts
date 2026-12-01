"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getSession } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { signInUrl } from "@/lib/safe-next";
import { updateMyPreferences } from "@/modules/identity";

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
