import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import type { NotificationAction, NotificationType } from "../rules/catalog";
import { idSchema } from "../schemas";
import type { SubjectType } from "./listMine";

/** One of the caller's notifications, as acting on it needs it (research R7). */
export type NotificationForAction = {
  id: string;
  type: NotificationType;
  /** The buttons it offered. */
  actions: NotificationAction[];
  subject: { type: SubjectType; id: string } | null;
  params: Record<string, unknown>;
  link: string;
};

/**
 * One of the caller's own notifications, for a button on it (spec 008,
 * AC-3.8; contracts/routes.md `POST /api/notifications/[id]/action`). Null
 * for anyone else's, a deleted one, or an unknown or malformed id, so the
 * route can't tell them apart (404).
 */
export async function getForAction(
  tx: Transaction,
  notificationId: unknown,
): Promise<NotificationForAction | null> {
  const id = idSchema.safeParse(notificationId);
  if (!id.success) return null;
  const current = await requireMember(tx);
  const row = await tx
    .selectFrom("notifications.queue")
    .select(["id", "type", "actions", "subject_type", "subject_id", "params", "link"])
    .where("id", "=", id.data)
    .where("member_id", "=", current.member.id)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!row) return null;
  return {
    id: row.id,
    type: row.type as NotificationType,
    actions: row.actions as NotificationAction[],
    subject:
      row.subject_type && row.subject_id
        ? { type: row.subject_type as SubjectType, id: row.subject_id }
        : null,
    params: (row.params ?? {}) as Record<string, unknown>,
    link: row.link,
  };
}
