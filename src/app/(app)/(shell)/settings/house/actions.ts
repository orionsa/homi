"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";

import { getSession } from "@/lib/auth";
import { removeCalendarsAfterResponse } from "@/lib/calendar/remove-after";
import { withUserTransaction } from "@/lib/db/transaction";
import { formErrorOf, type FormError } from "@/lib/form-errors";
import { log } from "@/lib/log";
import { photoChoice, type PhotoChoice } from "@/lib/photos/form";
import { houseCoverPath, isPhotoType } from "@/lib/photos/paths";
import { uploadPhoto } from "@/lib/photos/storage";
import { isReleased } from "@/lib/release";
import { signInUrl } from "@/lib/safe-next";
import { isAssistantError, releaseHouse as releaseTelegrams } from "@/modules/assistant";
import { isGoogleError, releaseHouse } from "@/modules/google";
import { deleteHouse, getCurrentMember, setHouseCover, updateHouse } from "@/modules/identity";

export type HouseSettingsState =
  { saved: true; palette?: string; look?: string } | { error: FormError | "nameRequired" } | null;

/**
 * Saves the house's name, emoji, colours and cover photo (spec 002, AC-4.1;
 * contracts/routes.md `/settings/house`). The form sends either the look or, in
 * today's design, the accent palette; the other one stays as it was (spec 012).
 * Admins and adults. Every member sees the change on their next screen; the
 * whole app redraws for the person who saved it.
 */
export async function saveHouseAction(
  _previous: HouseSettingsState,
  formData: FormData,
): Promise<HouseSettingsState> {
  if (!(await isReleased("houses"))) notFound();
  const user = await getSession();
  if (!user) redirect(signInUrl("/settings/house"));

  const name = String(formData.get("name") ?? "");
  if (name.trim() === "") return { error: "nameRequired" };
  const emoji = String(formData.get("emoji") ?? "");
  const palette = textOf(formData, "accentPalette");
  const look = textOf(formData, "look");
  let cover: PhotoChoice;
  try {
    cover = photoChoice(formData, "cover");
  } catch {
    return { error: "invalid" };
  }

  let houseId: string;
  try {
    houseId = await withUserTransaction(user, async (tx) => {
      await updateHouse(tx, {
        name,
        emoji: emoji === "" ? null : emoji,
        accentPalette: palette,
        look,
      });
      if (cover.kind === "remove") await setHouseCover(tx, null);
      return (await getCurrentMember(tx))!.house.id;
    });
  } catch (error) {
    return { error: formErrorOf(error) };
  }

  if (cover.kind === "new" && isPhotoType(cover.file.type)) {
    try {
      const path = houseCoverPath(houseId, cover.file.type, randomUUID());
      await uploadPhoto(path, cover.file);
      await withUserTransaction(user, (tx) => setHouseCover(tx, path));
    } catch (error) {
      log.error("A house's cover photo couldn't be stored.", { houseId, error });
      revalidatePath("/", "layout");
      return { error: "photo" };
    }
  }
  revalidatePath("/", "layout");
  return { saved: true, palette, look };
}

/** A field's text, or nothing if the form didn't send it. */
function textOf(formData: FormData, field: string): string | undefined {
  const value = formData.get(field);
  return typeof value === "string" ? value : undefined;
}

export type DeleteHouseState = { error: FormError } | null;

/**
 * Deletes the house after the admin typed its name (spec 002, AC-5.1,
 * AC-5.2); then the create-or-join screen, where they can restore it for 30
 * days. Refused for anyone but an admin (AC-5.6) or a name that doesn't match.
 */
export async function deleteHouseAction(
  _previous: DeleteHouseState,
  formData: FormData,
): Promise<DeleteHouseState> {
  if (!(await isReleased("houses"))) notFound();
  const user = await getSession();
  if (!user) redirect(signInUrl("/settings/house"));
  try {
    await withUserTransaction(user, async (tx) => {
      // Spec 013 (AC-6.2): every adult's Google Calendar stops, even while its
      // switch is off. A name that doesn't match undoes this too.
      await releaseHouse(tx);
      // Spec 016 (AC-5.5): every adult's Telegram is disconnected too.
      await releaseTelegrams(tx);
      await deleteHouse(tx, String(formData.get("typedName") ?? ""));
    });
  } catch (error) {
    // Not an admin (any more): the same answer as identity's own.
    if (isGoogleError(error) || isAssistantError(error)) return { error: "not-allowed" };
    return { error: formErrorOf(error) };
  }
  removeCalendarsAfterResponse();
  revalidatePath("/", "layout");
  redirect("/no-house");
}
