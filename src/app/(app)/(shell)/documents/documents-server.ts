import "server-only";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { ZodError } from "zod";

import { getMembership, getSession, requireMember } from "@/lib/auth";
import type { SignedInUser } from "@/lib/db/transaction";
import { sendHouseAfterResponse } from "@/lib/notifications/send-after";
import { isReleased, requireReleased } from "@/lib/release";
import { signInUrl } from "@/lib/safe-next";
import { isDocumentError, type DocumentErrorCode } from "@/modules/documents";

/**
 * What every documents page and action shares (spec 010,
 * contracts/routes.md; research R11). Documents need both the `documents`
 * and the `tasks` switches: while either is off in production, every page
 * and action answers "page not found".
 */

/** Whether documents are released: both switches on (AC-8.6). */
export async function documentsReleased(): Promise<boolean> {
  return (await isReleased("documents")) && (await isReleased("tasks"));
}

/** For a documents page: both switches, then the signed-in member and house. */
export async function documentsPage() {
  await requireReleased("documents");
  await requireReleased("tasks");
  return requireMember();
}

/** For a documents action: both switches, then the signed-in person (or sign-in, back to `path`). */
export async function documentsAction(path: string): Promise<SignedInUser> {
  if (!(await documentsReleased())) notFound();
  const user = await getSession();
  if (!user) redirect(signInUrl(path));
  return user;
}

/**
 * After any documents change: the documents pages, Tasks (a renewal task
 * may have been made, moved or cancelled), Today and the bills, which list
 * their documents (contracts/routes.md, "Rules for the new routes"). And a
 * "Renewal coming up" the change made goes out right after the response, as
 * after a change in tasks or money (spec 008, research R4), not at the next
 * minute's `notifications-send` job, which also never runs locally.
 */
export async function afterDocumentsChange(): Promise<void> {
  revalidatePath("/documents", "layout");
  revalidatePath("/tasks", "layout");
  revalidatePath("/money/bills", "layout");
  revalidatePath("/", "layout");
  const current = await getMembership();
  if (current) sendHouseAfterResponse(current.house.id);
}

/**
 * What a documents screen shows when a change is refused: the module's
 * code ("documents.errors" in messages/*.json), or "invalid" for input that
 * fails its checks. Anything else is a real fault, thrown on to the error page.
 */
export function documentErrorOf(error: unknown): DocumentErrorCode {
  if (isDocumentError(error)) return error.code;
  if (error instanceof ZodError) return "invalid";
  throw error;
}
