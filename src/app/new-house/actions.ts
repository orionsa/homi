"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";

import { getSession, getSignInProfile } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { formErrorOf, type FormError } from "@/lib/form-errors";
import { log } from "@/lib/log";
import { photoChoice, type PhotoChoice } from "@/lib/photos/form";
import { houseCoverPath, isPhotoType } from "@/lib/photos/paths";
import { uploadPhoto } from "@/lib/photos/storage";
import { isReleased } from "@/lib/release";
import { signInUrl } from "@/lib/safe-next";
import { setUpHouseMoney } from "@/modules/finance";
import { createHouse, setHouseCover } from "@/modules/identity";
import { setUpHouseShopping } from "@/modules/shopping";

export type NewHouseState = { error: FormError | "nameRequired" } | null;

/**
 * The house step (spec 002, US1; contracts/routes.md `/new-house`): creates
 * the house with the person as its admin (AC-1.2), named from their sign-in
 * account until the "you" step (AC-1.4), with its default money categories
 * (spec 003, AC-7.1) and its Supermarket list (spec 005, AC-3.7), then stores the cover photo if one was chosen, and goes
 * on to "you". The house exists from here on (FR-004).
 */
export async function createHouseAction(
  _previous: NewHouseState,
  formData: FormData,
): Promise<NewHouseState> {
  if (!(await isReleased("houses"))) notFound();
  const user = await getSession();
  if (!user) redirect(signInUrl("/new-house"));

  const name = String(formData.get("name") ?? "");
  if (name.trim() === "") return { error: "nameRequired" };
  const emoji = String(formData.get("emoji") ?? "");
  // The form sends the look or, in today's design, the accent palette (spec 012).
  const palette = formData.get("accentPalette");
  const look = formData.get("look");
  let cover: PhotoChoice;
  try {
    cover = photoChoice(formData, "cover");
  } catch {
    return { error: "invalid" };
  }

  const profile = await getSignInProfile();
  let houseId: string;
  try {
    ({ houseId } = await withUserTransaction(user, async (tx) => {
      const created = await createHouse(tx, {
        name,
        emoji: emoji === "" ? null : emoji,
        accentPalette: typeof palette === "string" && palette !== "" ? palette : undefined,
        look: typeof look === "string" && look !== "" ? look : undefined,
        displayName: profile?.name ?? "?",
        color: 1,
      });
      // Spec 003 (AC-7.1): the house's default money categories, in the same
      // change, so a house never exists without them.
      await setUpHouseMoney(tx);
      // Spec 005 (AC-3.7): its Supermarket list, with the Supermarket
      // category just added, also in the same change.
      await setUpHouseShopping(tx);
      return created;
    }));
  } catch (error) {
    return { error: formErrorOf(error) };
  }

  if (cover.kind === "new" && isPhotoType(cover.file.type)) {
    // The house exists either way; a cover that fails can be added later.
    try {
      const path = houseCoverPath(houseId, cover.file.type, randomUUID());
      await uploadPhoto(path, cover.file);
      await withUserTransaction(user, (tx) => setHouseCover(tx, path));
    } catch (error) {
      log.error("The new house's cover photo couldn't be stored.", { houseId, error });
    }
  }

  revalidatePath("/", "layout");
  redirect("/setup/you");
}
