"use server";

import { revalidatePath } from "next/cache";

import { withUserTransaction } from "@/lib/db/transaction";
import { markAllRead, markRead, type NotificationErrorCode } from "@/modules/notifications";

import { notificationsAction, notificationsErrorOf } from "./notifications-server";

/** What the list's actions answer: done, or the refusal's code. */
export type ReadResult = { status: "ok" } | { status: "error"; code: NotificationErrorCode };

/**
 * "Mark all as read" on the list (spec 008, AC-2.5): every unread
 * notification of the person's is read, and the bell loses its number.
 */
export async function markAllReadAction(): Promise<ReadResult> {
  const user = await notificationsAction("/notifications");
  try {
    await withUserTransaction(user, markAllRead);
  } catch (error) {
    return { status: "error", ...notificationsErrorOf(error) };
  }
  revalidatePath("/", "layout");
  return { status: "ok" };
}

/**
 * Marks one notification read (AC-2.4, AC-2.6): a row of the list opens its
 * link with `?n=<id>`, as a phone notification does, and the frame calls this
 * with it. Only the person's own; an unknown or someone else's id is refused.
 */
export async function markReadAction(id: string, path: string): Promise<ReadResult> {
  const user = await notificationsAction(path);
  try {
    await withUserTransaction(user, (tx) => markRead(tx, id));
  } catch (error) {
    return { status: "error", ...notificationsErrorOf(error) };
  }
  return { status: "ok" };
}
