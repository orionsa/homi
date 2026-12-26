import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireAdult } from "../../current";
import { refusalsAsGoogleErrors } from "../../errors";
import { withdrawOwnStopped } from "./connect";

/**
 * "Disconnect Google Calendar" (spec 013, AC-6.1): syncing stops now, with the
 * caller's transaction. The "Homi" calendar is removed right after the answer
 * (`removeCalendars`); until then Homi keeps the access, for that alone
 * (research R9). Google isn't asked to revoke anything: that would also end
 * Google Sheets' access and the nightly backup's (research R2). Without a
 * connection there's nothing to do.
 */
export async function disconnectCalendar(tx: Transaction): Promise<void> {
  const { member } = await requireAdult(tx);
  await refusalsAsGoogleErrors(() => sql`select google.disconnect_calendar()`.execute(tx));
  await withdrawOwnStopped(tx, member.id);
}
