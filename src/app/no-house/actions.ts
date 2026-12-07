"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";

import { getSession } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { formErrorOf, type FormError } from "@/lib/form-errors";
import { isReleased } from "@/lib/release";
import { signInUrl } from "@/lib/safe-next";
import { restoreHouse } from "@/modules/identity";

export type RestoreState = { error: FormError } | null;

/**
 * Restores a deleted house after its former admin confirmed (spec 002,
 * AC-5.3, AC-5.4); then its home screen. Anything the database won't
 * restore comes back as "not-restorable".
 */
export async function restoreHouseAction(houseId: string): Promise<RestoreState> {
  if (!(await isReleased("houses"))) notFound();
  const user = await getSession();
  if (!user) redirect(signInUrl("/no-house"));
  try {
    await withUserTransaction(user, (tx) => restoreHouse(tx, houseId));
  } catch (error) {
    return { error: formErrorOf(error) };
  }
  revalidatePath("/", "layout");
  redirect("/");
}
