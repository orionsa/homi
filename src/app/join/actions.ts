"use server";

import { notFound, redirect } from "next/navigation";

import { isReleased } from "@/lib/release";

import { tokenFromPasted } from "./pasted-link";

export type PasteState = { error: "notALink" } | null;

/** Opens a pasted invite link at /join/<token> (spec 002, AC-2.7). */
export async function openPastedLinkAction(
  _previous: PasteState,
  formData: FormData,
): Promise<PasteState> {
  if (!(await isReleased("houses"))) notFound();
  const token = tokenFromPasted(String(formData.get("link") ?? ""));
  if (!token) return { error: "notALink" };
  redirect(`/join/${token}`);
}
