import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";

/**
 * Erasing a person's account (spec 011, AC-6.4), for the account-erasure path
 * only (a system transaction; the database function refuses anyone else).
 * Their connections, tokens, spreadsheets' records and runs are removed for
 * good, with their audit entries: the constitution's one exception to soft
 * delete. The spreadsheets in their own Google Drive stay.
 *
 * Their Google Calendar goes the same way (spec 013, AC-6.2; migration 0048),
 * the "Homi" calendar in their Google account included. Until that's removed,
 * at most 24 hours, its connection and access stay, marked, and are then
 * deleted for good: follow this with `removeCalendarsAfterResponse`, or leave
 * it to the `google-calendar-sync` job.
 */
export async function eraseMember(tx: Transaction, memberId: string): Promise<void> {
  const member = z.uuid().parse(memberId);
  await sql`select google.erase_member(${member}::uuid)`.execute(tx);
}
