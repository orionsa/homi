import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";
import { log } from "@/lib/log";
import { getMemberNames } from "@/modules/identity";

import { requireMember } from "../current";
import { writeNotification } from "../messages";
import type { NotificationAction, NotificationType } from "../rules/catalog";

/** How many notifications the list shows at a time (contracts/routes.md). */
export const PAGE_SIZE = 30;

/** How long a notification stays in the list (AC-2.8). Older rows stay in the database, hidden. */
export const LIST_DAYS = 90;

export type SubjectType =
  "task" | "event" | "series" | "trip" | "bill_period" | "spreadsheet" | "calendar";

/** One notification as the list shows it, written in the caller's language. */
export type ListedNotification = {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  /** Where it opens: a path inside Homi. */
  link: string;
  createdAt: Date;
  read: boolean;
  /** The buttons it offered; the screen shows those that still apply (T012). */
  actions: NotificationAction[];
  subject: { type: SubjectType; id: string } | null;
};

export type NotificationPage = {
  notifications: ListedNotification[];
  /** Where the next page starts (`before`), or null when this is the last. */
  next: string | null;
};

const listSchema = z.object({
  /** Only notifications listed after this one (its id): the next page. */
  before: z.uuid().nullish(),
});

/**
 * The caller's notification list (spec 008, AC-2.3, AC-2.8, AC-3.10;
 * contracts/notifications-module.md): the last 90 days, newest first, 30 at a
 * time, each written now in the caller's language, with names as they are
 * now ("former member", "deleted member"). Only the caller's own.
 */
export async function listMine(tx: Transaction, input: unknown = {}): Promise<NotificationPage> {
  const { before } = listSchema.parse(input ?? {});
  const current = await requireMember(tx);
  const rows = await tx
    .selectFrom("notifications.queue")
    .select([
      "id",
      "type",
      "actor_member_id",
      "params",
      "link",
      "actions",
      "subject_type",
      "subject_id",
      "created_at",
      "read_at",
    ])
    .where("member_id", "=", current.member.id)
    .where("deleted_at", "is", null)
    .where("created_at", ">", sql<Date>`now() - make_interval(days => ${LIST_DAYS})`)
    // After the previous page's last row, by the database's own times.
    .$if(Boolean(before), (query) =>
      query.where(
        sql<boolean>`(created_at, id) < (select q.created_at, q.id from notifications.queue q where q.id = ${before!})`,
      ),
    )
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(PAGE_SIZE + 1)
    .execute();

  const shown = rows.slice(0, PAGE_SIZE);
  const people = await getMemberNames(
    tx,
    shown.flatMap((row) => (row.actor_member_id ? [row.actor_member_id] : [])),
  );
  const context = {
    language: current.member.language,
    timeZone: current.house.timeZone,
    people,
  };
  const notifications: ListedNotification[] = [];
  for (const row of shown) {
    let written: { title: string; body: string };
    try {
      written = writeNotification(
        {
          type: row.type as NotificationType,
          actorMemberId: row.actor_member_id,
          params: row.params,
        },
        context,
      );
    } catch (error) {
      // A row its text can't use (a bug): left out rather than breaking the list.
      log.error("A notification couldn't be written for the list", { type: row.type, error });
      continue;
    }
    notifications.push({
      id: row.id,
      type: row.type as NotificationType,
      ...written,
      link: row.link,
      createdAt: row.created_at,
      read: row.read_at !== null,
      actions: row.actions as NotificationAction[],
      subject:
        row.subject_type && row.subject_id
          ? { type: row.subject_type as SubjectType, id: row.subject_id }
          : null,
    });
  }
  const last = shown.at(-1);
  return {
    notifications,
    next: rows.length > PAGE_SIZE && last ? last.id : null,
  };
}
