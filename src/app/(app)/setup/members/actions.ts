"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";

import { getSession } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { parseEnv } from "@/lib/env";
import { formErrorOf, type FormError } from "@/lib/form-errors";
import { log } from "@/lib/log";
import { photoChoice, type PhotoChoice } from "@/lib/photos/form";
import { isPhotoType, memberPhotoPath } from "@/lib/photos/paths";
import { uploadPhoto } from "@/lib/photos/storage";
import { isReleased } from "@/lib/release";
import { signInUrl } from "@/lib/safe-next";
import {
  addKid,
  createInvite,
  finishSetupStep,
  getSetupChecklist,
  getCurrentMember,
  setMemberPhoto,
} from "@/modules/identity";

import { afterMembersStep, visibleSteps } from "../next-step";
import { setupReleases } from "../releases";

/** The signed-in person, while the feature is on; otherwise "not found" or sign-in. */
async function signedIn(path: string) {
  if (!(await isReleased("houses"))) notFound();
  const user = await getSession();
  if (!user) redirect(signInUrl(path));
  return user;
}

export type InviteState = { link: string } | { error: FormError } | null;

/**
 * A new invite link (spec 002, AC-3.1, AC-1.5): single-use, for 7 days. The
 * link is shown once; only its hash is stored. Never logged.
 */
export async function createInviteAction(): Promise<InviteState> {
  const user = await signedIn("/setup/members");
  try {
    const { token } = await withUserTransaction(user, createInvite);
    return { link: new URL(`/join/${token}`, parseEnv(process.env).appUrl).toString() };
  } catch (error) {
    return { error: formErrorOf(error) };
  }
}

export type KidState = { added: string } | { error: FormError } | null;

/** Adds a kid, then their photo if one was chosen (spec 002, AC-3.4, AC-1.5). */
export async function addKidAction(_previous: KidState, formData: FormData): Promise<KidState> {
  const user = await signedIn("/setup/members");
  let photo: PhotoChoice;
  try {
    photo = photoChoice(formData, "photo");
  } catch {
    return { error: "invalid" };
  }
  const birthDate = String(formData.get("birthDate") ?? "");
  let kid: { memberId: string; houseId: string; name: string };
  try {
    kid = await withUserTransaction(user, async (tx) => {
      const name = String(formData.get("displayName") ?? "");
      const { memberId } = await addKid(tx, {
        displayName: name,
        color: Number(formData.get("color")),
        birthDate: birthDate === "" ? null : birthDate,
      });
      const current = await getCurrentMember(tx);
      return { memberId, houseId: current!.house.id, name: name.trim() };
    });
  } catch (error) {
    return { error: formErrorOf(error) };
  }

  if (photo.kind === "new" && isPhotoType(photo.file.type)) {
    try {
      const path = memberPhotoPath(kid.houseId, kid.memberId, photo.file.type, randomUUID());
      await uploadPhoto(path, photo.file);
      await withUserTransaction(user, (tx) => setMemberPhoto(tx, kid.memberId, path));
    } catch (error) {
      log.error("A kid's photo couldn't be stored.", { memberId: kid.memberId, error });
      return { error: "photo" };
    }
  }
  revalidatePath("/", "layout");
  return { added: kid.name };
}

/**
 * "Done": the members step is finished for the house (AC-1.7); then
 * "Money basics" while money is released and it isn't finished (spec 003,
 * AC-8.1), otherwise home.
 */
export async function finishMembersStepAction(): Promise<void> {
  const user = await signedIn("/setup/members");
  const steps = await withUserTransaction(user, async (tx) => {
    await finishSetupStep(tx, "members");
    return getSetupChecklist(tx);
  });
  revalidatePath("/", "layout");
  redirect(afterMembersStep(visibleSteps(steps, await setupReleases())));
}
