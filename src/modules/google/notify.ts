import type { Transaction } from "@/lib/db/transaction";
import { enqueue, withdraw } from "@/modules/notifications";

/**
 * "Your Homi spreadsheet couldn't be updated" (spec 011, research R10), to
 * the adult whose spreadsheet it is and nobody else. It opens the export
 * screen, which says why.
 */
const TYPE = "sheets_export_failed";

export async function tellCopyFailed(
  tx: Transaction,
  about: { houseId: string; memberId: string; spreadsheetId: string; result: string },
  now: Date,
): Promise<void> {
  await enqueue(
    tx,
    {
      houseId: about.houseId,
      recipients: [about.memberId],
      type: TYPE,
      subject: { type: "spreadsheet", id: about.spreadsheetId },
      params: {},
      link: "/money/export",
      // Once per failure; the same thing going wrong again later is a new one.
      dedupeKey: `${TYPE}:${about.spreadsheetId}:${about.result}:${now.toISOString()}`,
    },
    now,
  );
}

/** Takes back one that's still waiting (quiet hours), once it no longer applies. */
export async function withdrawCopyFailed(tx: Transaction, spreadsheetId: string): Promise<void> {
  await withdraw(tx, { subject: { type: "spreadsheet", id: spreadsheetId }, types: [TYPE] });
}
