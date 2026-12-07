"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";

import { getSession } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { formErrorOf, type FormError } from "@/lib/form-errors";
import { log } from "@/lib/log";
import { photoChoice, type PhotoChoice } from "@/lib/photos/form";
import { isPhotoType, memberPhotoPath } from "@/lib/photos/paths";
import { fetchOwnGooglePicture, uploadPhoto } from "@/lib/photos/storage";
import { isReleased } from "@/lib/release";
import { signInUrl } from "@/lib/safe-next";
import {
  finishSetupStep,
  getCurrentMember,
  setMemberPhoto,
  updateMyProfile,
} from "@/modules/identity";

import { safeNextStep } from "../next-step";

export type YouState = { error: FormError } | null;

/**
 * The "you" step (spec 002, AC-1.4; contracts/routes.md `/setup/you`): saves
 * the member's name and colour, then their photo: a new one, none, or the
 * Google picture the step offered. Saving finishes the step (AC-1.6); then on
 * to the next step.
 */
export async function saveYouAction(_previous: YouState, formData: FormData): Promise<YouState> {
  if (!(await isReleased("houses"))) notFound();
  const user = await getSession();
  if (!user) redirect(signInUrl("/setup/you"));
  const next = safeNextStep(formData.get("next"));

  let photo: PhotoChoice;
  try {
    photo = photoChoice(formData, "photo");
  } catch {
    return { error: "invalid" };
  }

  let member: { houseId: string; memberId: string; hasPhoto: boolean };
  try {
    member = await withUserTransaction(user, async (tx) => {
      await updateMyProfile(tx, {
        displayName: String(formData.get("displayName") ?? ""),
        color: Number(formData.get("color")),
      });
      await finishSetupStep(tx, "you");
      const current = await getCurrentMember(tx);
      if (!current) throw new Error("No membership after saving it.");
      return {
        houseId: current.house.id,
        memberId: current.member.id,
        hasPhoto: current.member.photoPath !== null,
      };
    });
  } catch (error) {
    return { error: formErrorOf(error) };
  }

  try {
    const keepGoogle =
      photo.kind === "keep" && formData.get("googlePhoto") === "1" && !member.hasPhoto;
    const file =
      photo.kind === "new" ? photo.file : keepGoogle ? await fetchOwnGooglePicture() : null;
    if (file && isPhotoType(file.type)) {
      const path = memberPhotoPath(member.houseId, member.memberId, file.type, randomUUID());
      await uploadPhoto(path, file);
      await withUserTransaction(user, (tx) => setMemberPhoto(tx, member.memberId, path));
    } else if (photo.kind === "remove") {
      await withUserTransaction(user, (tx) => setMemberPhoto(tx, member.memberId, null));
    }
  } catch (error) {
    log.error("A member's photo couldn't be stored.", { memberId: member.memberId, error });
    revalidatePath("/", "layout");
    return { error: "photo" };
  }

  revalidatePath("/", "layout");
  redirect(next);
}
