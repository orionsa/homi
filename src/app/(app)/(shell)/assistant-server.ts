import "server-only";

import { notFound, redirect } from "next/navigation";

import { getSession, requireMember } from "@/lib/auth";
import type { SignedInUser } from "@/lib/db/transaction";
import { parseEnv } from "@/lib/env";
import { isReleased, requireReleased } from "@/lib/release";
import { signInUrl } from "@/lib/safe-next";
import { assistantSetup, type AssistantSetup } from "@/modules/assistant";

/**
 * What the assistant's two screens share (spec 016, contracts/assistant.md):
 * both answer "page not found" while the `assistant` switch is off in
 * production (FR-016), and to a kid.
 */
export async function assistantPage() {
  await requireReleased("assistant");
  const current = await requireMember();
  if (current.member.role === "kid") notFound();
  return current;
}

export async function assistantAction(path: string): Promise<SignedInUser> {
  if (!(await isReleased("assistant"))) notFound();
  const user = await getSession();
  if (!user) redirect(signInUrl(path));
  return user;
}

/** The bot and the AI from the settings, or null where they aren't set up. */
export const currentSetup = (): AssistantSetup | null => assistantSetup(parseEnv(process.env));
