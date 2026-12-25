import type { Transaction } from "@/lib/db/transaction";

import { requireAdult } from "../current";
import { GoogleError } from "../errors";
import { withdrawCopyFailed } from "../notify";
import { lockSpreadsheets } from "./runs";

/**
 * "Keep it up to date" on or off (spec 011, AC-3.1, AC-3.5), for the
 * caller's latest spreadsheet in the connected account. While on, Homi
 * refreshes it every night (refresh.ts). Turning it on starts afresh: earlier
 * failed nights no longer count.
 */
export async function setKeepUpToDate(tx: Transaction, on: boolean): Promise<void> {
  const { member } = await requireAdult(tx);
  await lockSpreadsheets(tx, member.id);
  const connection = await tx
    .selectFrom("google.drive_connections")
    .select("id")
    .where("member_id", "=", member.id)
    .where("ended_at", "is", null)
    .where("deleted_at", "is", null)
    // Someone ending it now waits until this is saved. A copy of an ended
    // connection is never refreshed, whatever its switch says.
    .forUpdate()
    .executeTakeFirst();
  if (!connection) throw new GoogleError("not_connected");
  const latest = await tx
    .selectFrom("google.spreadsheets")
    .select("id")
    .where("connection_id", "=", connection.id)
    .where("deleted_at", "is", null)
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();
  if (!latest) throw new GoogleError("no_spreadsheet");
  await tx
    .updateTable("google.spreadsheets")
    .set(
      on
        ? { keep_up_to_date: true, failed_nights: 0, stopped_at: null }
        : { keep_up_to_date: false },
    )
    .where("id", "=", latest.id)
    .execute();
  if (on) await withdrawCopyFailed(tx, latest.id);
}
