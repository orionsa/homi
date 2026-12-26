import type { Transaction } from "@/lib/db/transaction";

import { requireAdult } from "../current";

export type CalendarScreen = {
  /** The caller's own Google account, or null when none is connected. */
  connected: { email: string } | null;
};

/**
 * What the Google Calendar screen shows (spec 013, contracts/routes.md), for
 * the signed-in adult and about them alone: another adult's account is never
 * here, and neither is a token.
 */
export async function getCalendarScreen(tx: Transaction): Promise<CalendarScreen> {
  const { member } = await requireAdult(tx);
  const active = await tx
    .selectFrom("google.calendar_connections")
    .select("google_email")
    .where("member_id", "=", member.id)
    .where("ended_at", "is", null)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  return { connected: active ? { email: active.google_email } : null };
}
