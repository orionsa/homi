"use server";

import { z } from "zod";

import { userForAction, type SignedOutResult } from "@/lib/auth";

export type DraftState = SignedOutResult | { status: "saved" } | null;

/**
 * Pretends to save, for the expired-session check. It stores nothing: it only
 * checks the session, as every real action will.
 */
export async function saveDraft(_previous: DraftState, formData: FormData): Promise<DraftState> {
  z.string()
    .max(1000)
    .parse(formData.get("text") ?? "");
  const user = await userForAction();
  if ("status" in user) return user;
  return { status: "saved" };
}
