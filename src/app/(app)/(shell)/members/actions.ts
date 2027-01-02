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
  cancelInvite,
  changeRole,
  getCurrentMember,
  removeMember,
  setMemberPhoto,
  updateKid,
} from "@/modules/identity";

/**
 * The members screens' actions (spec 002, T015; contracts/routes.md
 * `/members…`). Each checks the release switch and the session, then calls
 * the identity module in one user transaction; the module and the database
 * check the role. Refusals come back as translation keys.
 */

async function signedIn(path: string) {
  if (!(await isReleased("houses"))) notFound();
  const user = await getSession();
  if (!user) redirect(signInUrl(path));
  return user;
}

export type MemberFormState = { error: FormError } | null;

/** Cancels a pending invite link (AC-3.2); the list then shows it gone. */
export async function cancelInviteAction(
  _previous: MemberFormState,
  formData: FormData,
): Promise<MemberFormState> {
  const user = await signedIn("/members");
  try {
    await withUserTransaction(user, (tx) => cancelInvite(tx, String(formData.get("inviteId"))));
  } catch (error) {
    return { error: formErrorOf(error) };
  } finally {
    revalidatePath("/members");
  }
  return null;
}

/** Makes an adult admin or an admin adult (AC-3.5, AC-3.6). */
export async function changeRoleAction(
  _previous: MemberFormState,
  formData: FormData,
): Promise<MemberFormState> {
  const memberId = String(formData.get("memberId"));
  const user = await signedIn(`/members/${memberId}`);
  try {
    await withUserTransaction(user, (tx) => changeRole(tx, memberId, String(formData.get("role"))));
  } catch (error) {
    return { error: formErrorOf(error) };
  }
  revalidatePath("/members", "layout");
  return null;
}

/** Removes a member after the admin confirmed (AC-3.7); then the members list. */
export async function removeMemberAction(
  _previous: MemberFormState,
  formData: FormData,
): Promise<MemberFormState> {
  const memberId = String(formData.get("memberId"));
  const user = await signedIn(`/members/${memberId}`);
  try {
    await withUserTransaction(user, async (tx) => {
      // Spec 003 (AC-4.7; research R9): their recurring income ends with this
      // month, in the same change, before identity's own (afterwards the
      // house's money is out of reach for someone who left).
      await endIncomeOf(tx, memberId);
      // Spec 007 (AC-10.3; decision #76): their waiting and accepted tasks go
      // back to the open pool and they leave every rotation, before identity's
      // own change, in the same transaction.
      await releaseMemberTasks(tx, memberId);
      // Spec 008 (AC-6.1): their waiting notifications are dropped and their
      // devices turned off, in the same transaction.
      await releaseMember(tx, memberId);
      // Spec 011 (AC-6.3): Homi forgets their Google Drive, even while the
      // export's switch is off, so nothing is left behind. Spec 013 (AC-6.2):
      // their Google Calendar stops too.
      await releaseDriveAccess(tx, memberId);
      // Spec 016 (AC-5.5): their Telegram is disconnected.
      await releaseTelegram(tx, memberId);
      await removeMember(tx, memberId);
    });
  } catch (error) {
    return { error: formErrorOf(error) };
  }
  removeCalendarsAfterResponse();
  revalidatePath("/", "layout");
  redirect("/members");
}

/** Saves a kid's name, birth date, colour and photo (AC-3.4); then the members list. */
export async function updateKidAction(
  _previous: MemberFormState,
  formData: FormData,
): Promise<MemberFormState> {
  const memberId = String(formData.get("memberId"));
  const user = await signedIn(`/members/${memberId}`);
  let photo: PhotoChoice;
  try {
    photo = photoChoice(formData, "photo");
  } catch {
    return { error: "invalid" };
  }
  const birthDate = String(formData.get("birthDate") ?? "");
  let houseId: string;
  try {
    houseId = await withUserTransaction(user, async (tx) => {
      await updateKid(tx, memberId, {
        displayName: String(formData.get("displayName") ?? ""),
        color: Number(formData.get("color")),
        birthDate: birthDate === "" ? null : birthDate,
      });
      if (photo.kind === "remove") await setMemberPhoto(tx, memberId, null);
      return (await getCurrentMember(tx))!.house.id;
    });
  } catch (error) {
    return { error: formErrorOf(error) };
  }

  if (photo.kind === "new" && isPhotoType(photo.file.type)) {
    try {
      const path = memberPhotoPath(houseId, memberId, photo.file.type, randomUUID());
      await uploadPhoto(path, photo.file);
      await withUserTransaction(user, (tx) => setMemberPhoto(tx, memberId, path));
    } catch (error) {
      log.error("A kid's photo couldn't be stored.", { memberId, error });
      return { error: "photo" };
    }
  }
  revalidatePath("/", "layout");
  redirect("/members");
}
