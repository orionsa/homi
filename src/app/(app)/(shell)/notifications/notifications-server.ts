import "server-only";

import { notFound, redirect } from "next/navigation";
import { ZodError } from "zod";

import { getSession, requireMember } from "@/lib/auth";
import type { SignedInUser } from "@/lib/db/transaction";
import { isReleased, requireReleased } from "@/lib/release";
import { signInUrl } from "@/lib/safe-next";
import { isNotificationError, type NotificationErrorCode } from "@/modules/notifications";

/**
 * What every notifications page and action shares (spec 008,
 * contracts/routes.md). Every notifications page starts with
 * `notificationsPage()`, every action with `notificationsAction()`: both
 * answer "page not found" while the `notifications` switch is off in
 * production (FR-018, AC-7.4).
 */

/** For a notifications page: the release switch, then the signed-in member and house. */
export async function notificationsPage() {
  await requireReleased("notifications");
  return requireMember();
}

/** For a notifications action: the release switch, then the signed-in person (or sign-in, back to `path`). */
export async function notificationsAction(path: string): Promise<SignedInUser> {
  if (!(await isReleased("notifications"))) notFound();
  const user = await getSession();
  if (!user) redirect(signInUrl(path));
  return user;
}

/**
 * What a notifications screen shows when a change is refused: the module's
 * refusal code ("notificationsErrors" in messages/*.json), or "invalid" for
 * input that fails its checks. Anything else is a real fault, thrown on.
 */
export function notificationsErrorOf(error: unknown): { code: NotificationErrorCode } {
  if (isNotificationError(error)) return { code: error.code };
  if (error instanceof ZodError) return { code: "invalid" };
  throw error;
}
