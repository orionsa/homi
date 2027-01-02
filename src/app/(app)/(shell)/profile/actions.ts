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
import { isPhotoType, memberPhotoPath } from "@/lib/photos/paths";
import { uploadPhoto } from "@/lib/photos/storage";
import { isReleased } from "@/lib/release";
import { signInUrl } from "@/lib/safe-next";
import { releaseMember as releaseTelegram } from "@/modules/assistant";
import { endIncomeOf } from "@/modules/finance";
import { releaseMember as releaseDriveAccess } from "@/modules/google";
import { releaseMember } from "@/modules/notifications";
import { releaseMemberTasks } from "@/modules/tasks";
import {
  getCurrentMember,
  leaveHouse,
  setMemberPhoto,
  updateMyPreferences,
  updateMyProfile,
} from "@/modules/identity";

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
    await withUserTransaction(user, async (tx) => {
      // Spec 003 (AC-4.7; research R9): their recurring income ends with this
      // month, in the same change, before they leave.
      const me = await getCurrentMember(tx);
      if (me) await endIncomeOf(tx, me.member.id);
      // Spec 007 (AC-10.3; decision #76): their tasks go back to the open pool.
      if (me) await releaseMemberTasks(tx, me.member.id);
      // Spec 008 (AC-6.1): nothing more reaches their phones.
      if (me) await releaseMember(tx, me.member.id);
      // Spec 011 (AC-6.3): Homi forgets their Google Drive, even while the
      // export's switch is off, so nothing is left behind. Spec 013 (AC-6.2):
      // their Google Calendar stops too.
      if (me) await releaseDriveAccess(tx, me.member.id);
      // Spec 016 (AC-5.5): their Telegram is disconnected.
      if (me) await releaseTelegram(tx, me.member.id);
      await leaveHouse(tx);
    });
  } catch (error) {
    return { error: formErrorOf(error) };
  }
  removeCalendarsAfterResponse();
  revalidatePath("/", "layout");
  redirect("/no-house");
}

export type ProfileState = { saved: true } | { error: FormError } | null;

/**
 * Saves the member's own name, colour and photo (spec 002, AC-4.2, FR-016):
 * a new photo (already shrunk on the phone, AC-4.4), none, or the one they
 * had. Shown everywhere they appear from the next screen on.
 */
export async function saveProfileAction(
  _previous: ProfileState,
  formData: FormData,
): Promise<ProfileState> {
  if (!(await isReleased("houses"))) notFound();
  const user = await getSession();
  if (!user) redirect(signInUrl("/profile"));
  let photo: PhotoChoice;
  try {
    photo = photoChoice(formData, "photo");
  } catch {
    return { error: "invalid" };
  }

  let member: { houseId: string; memberId: string };
  try {
    member = await withUserTransaction(user, async (tx) => {
      await updateMyProfile(tx, {
        displayName: String(formData.get("displayName") ?? ""),
        color: Number(formData.get("color")),
      });
      const current = (await getCurrentMember(tx))!;
      if (photo.kind === "remove") await setMemberPhoto(tx, current.member.id, null);
      return { houseId: current.house.id, memberId: current.member.id };
    });
  } catch (error) {
    return { error: formErrorOf(error) };
  }

  if (photo.kind === "new" && isPhotoType(photo.file.type)) {
    try {
      const path = memberPhotoPath(member.houseId, member.memberId, photo.file.type, randomUUID());
      await uploadPhoto(path, photo.file);
      await withUserTransaction(user, (tx) => setMemberPhoto(tx, member.memberId, path));
    } catch (error) {
      log.error("A member's photo couldn't be stored.", { memberId: member.memberId, error });
      revalidatePath("/", "layout");
      return { error: "photo" };
    }
  }
  revalidatePath("/", "layout");
  return { saved: true };
}
