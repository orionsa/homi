import "server-only";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { ZodError } from "zod";

import { getMembership, getSession, requireMember } from "@/lib/auth";
import { syncHouseCalendarsAfterResponse } from "@/lib/calendar/sync-after";
import type { SignedInUser } from "@/lib/db/transaction";
import { sendHouseAfterResponse } from "@/lib/notifications/send-after";
import { isReleased, requireReleased } from "@/lib/release";
import { signInUrl } from "@/lib/safe-next";
import { isTaskError, type TaskErrorCode, type TaskNow } from "@/modules/tasks";

/**
 * What every tasks and events page and action shares (spec 007,
 * contracts/routes.md). Every one of these pages starts with `tasksPage()`,
 * every action with `tasksAction()`: both answer "page not found" while the
 * `tasks` switch is off in production (FR-020, AC-10.4).
 */

/** For a tasks page: the release switch, then the signed-in member and house. */
export async function tasksPage() {
  await requireReleased("tasks");
  return requireMember();
}

/** For a tasks action: the release switch, then the signed-in person (or sign-in, back to `path`). */
export async function tasksAction(path: string): Promise<SignedInUser> {
  if (!(await isReleased("tasks"))) notFound();
  const user = await getSession();
  if (!user) redirect(signInUrl(path));
  return user;
}

/**
 * After any tasks or events change that was saved: the pages show it, and
 * right after the response, not at the next job's run,
 * - the notifications it made (asked, answered, a comment) go (spec 008,
 *   research R4);
 * - the house's connected Google calendars follow it (spec 013, research R4).
 */
export async function afterTasksChange(): Promise<void> {
  revalidateTasks();
  const current = await getMembership();
  if (!current) return;
  sendHouseAfterResponse(current.house.id);
  syncHouseCalendarsAfterResponse(current.house.id);
}

/** Every tasks and events page, and the frame (the menu's count), show it on the next visit. */
export function revalidateTasks(): void {
  revalidatePath("/tasks", "layout");
  revalidatePath("/events", "layout");
  revalidatePath("/", "layout");
}

/** A refusal, as the screens show it: its code ("tasksErrors" in messages/*.json), and for "changed" the task as it is now. */
export type TaskFormError = { code: TaskErrorCode; now?: TaskNow };

/**
 * What a tasks screen shows when a change is refused: the tasks module's
 * refusal code, or "invalid" for input that fails its checks. Anything else
 * is a real fault, thrown on to the friendly error page.
 */
export function taskErrorOf(error: unknown): TaskFormError {
  if (isTaskError(error))
    return error.now ? { code: error.code, now: error.now } : { code: error.code };
  if (error instanceof ZodError) return { code: "invalid" };
  throw error;
}
