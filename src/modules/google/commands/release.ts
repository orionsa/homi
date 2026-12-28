import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";

import { refusalsAsGoogleErrors } from "../errors";

/**
 * A member is leaving or being removed (spec 011, AC-6.3; research R11): Homi
 * forgets their access to Google Drive and stops keeping a spreadsheet up to
 * date. Their Google Calendar stops too (spec 013, AC-6.2); follow it with
 * `removeCalendarsAfterResponse`, which takes the calendar out of Google. Call it before identity's own change, in the same transaction. For
 * the member themself, or an admin of their house; the database checks.
 */
export async function releaseMember(tx: Transaction, memberId: string): Promise<void> {
  const member = z.uuid().parse(memberId);
  await refusalsAsGoogleErrors(() =>
    sql`select google.release_member(${member}::uuid)`.execute(tx),
  );
}

/**
 * The caller's house is being deleted (spec 013, AC-6.2; research R9): every
 * adult's calendar connection ends. Call it before identity's own change, in
 * the same transaction, and follow it with `removeCalendarsAfterResponse`. For
 * an admin of the house; the database checks. A house that's restored later
 * starts without connections.
 */
export async function releaseHouse(tx: Transaction): Promise<void> {
  await refusalsAsGoogleErrors(() => sql`select google.release_house()`.execute(tx));
}
