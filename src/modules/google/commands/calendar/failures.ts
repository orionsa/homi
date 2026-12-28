import type { Transaction } from "@/lib/db/transaction";

import { tellCalendarStopped } from "../../notify";
import { afterCalendarFailure, type CalendarFailure } from "../../rules/calendar-failure";
import {
  endCalendar,
  lockCalendar,
  readFailing,
  recordFailing,
  type ActiveCalendar,
} from "./store";

/**
 * What a failed sync does (spec 013, AC-5.1–5.3; research R7's table): counts
 * it, or ends the connection and forgets the access when trying again can't
 * help, and tells the adult when it's time. All in the caller's transaction, so
 * nobody is told of what wasn't saved. A connection that ended meanwhile, or
 * was given a new access by connecting again, is left alone.
 */
export async function countCalendarFailure(
  tx: Transaction,
  { id, houseId, memberId }: ActiveCalendar,
  failure: {
    kind: Exclude<CalendarFailure, "entry_gone">;
    /** A short code, never Google's own text. */
    code: string;
    /** The access the sync used, as stored. */
    secret: Buffer;
    at: Date;
  },
): Promise<void> {
  // Connecting and disconnecting take it too: one of them is first.
  await lockCalendar(tx, memberId);
  const before = await readFailing(tx, id);
  if (!before || (failure.kind === "access_lost" && !before.secret?.equals(failure.secret))) return;

  const after = afterCalendarFailure(failure.kind, before, failure.at);
  const failingSince = after.failingSince ?? failure.at;
  await recordFailing(tx, id, { code: failure.code, failingSince, toldAt: after.toldAt });
  if (after.end) await endCalendar(tx, id, after.end);
  if (after.notify) {
    const about = { houseId, memberId, connectionId: id, reason: failure.kind, failingSince };
    await tellCalendarStopped(tx, about, failure.at);
  }
}
