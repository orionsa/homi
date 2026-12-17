import type { Transaction } from "@/lib/db/transaction";

import { idSchema, type Language } from "../schemas";

/** What notifications need to know about a person: how to write to them, and on which clock. */
export type NotificationProfile = {
  houseId: string;
  /** The person's language: notifications are written in it (AC-3.10). */
  language: Language;
  /** Their house's time zone: quiet hours, dates and times follow it (AC-3.10, AC-5.7). */
  timeZone: string;
};

/**
 * Each person's language and their house's time zone (spec 008,
 * contracts/notifications-module.md), for `enqueue` and the sender. Ids
 * that aren't found (another house's, in a user transaction) are left out.
 * Removed members are included: the caller decides who may be notified
 * (`listAdults`).
 */
export async function getNotificationProfiles(
  tx: Transaction,
  memberIds: readonly string[],
): Promise<Map<string, NotificationProfile>> {
  const ids = idSchema
    .array()
    .max(500)
    .parse([...new Set(memberIds)]);
  const profiles = new Map<string, NotificationProfile>();
  if (ids.length === 0) return profiles;
  const rows = await tx
    .selectFrom("identity.members as m")
    .innerJoin("identity.houses as h", "h.id", "m.house_id")
    .select(["m.id", "m.house_id", "m.language", "h.time_zone"])
    .where("m.id", "in", ids)
    .execute();
  for (const row of rows) {
    profiles.set(row.id, {
      houseId: row.house_id,
      language: row.language as Language,
      timeZone: row.time_zone,
    });
  }
  return profiles;
}
