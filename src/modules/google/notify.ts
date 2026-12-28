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

/**
 * "Your Google Calendar stopped updating" (spec 013, research R8), to the
 * adult whose calendar it is and nobody else. It opens the Google Calendar
 * screen, which says why.
 */
const CALENDAR_TYPE = "calendar_sync_stopped";

export async function tellCalendarStopped(
  tx: Transaction,
  about: {
    houseId: string;
    memberId: string;
    connectionId: string;
    reason: string;
    failingSince: Date;
  },
  now: Date,
): Promise<void> {
  await enqueue(
    tx,
    {
      houseId: about.houseId,
      recipients: [about.memberId],
      type: CALENDAR_TYPE,
      subject: { type: "calendar", id: about.connectionId },
      params: {},
      link: "/profile/google-calendar",
      // Once per failure; a later outage is a new one.
      dedupeKey: `${CALENDAR_TYPE}:${about.connectionId}:${about.reason}:${about.failingSince.toISOString()}`,
    },
    now,
  );
}

/** Takes back one that's still waiting (quiet hours), once syncing works or they connected again. */
export async function withdrawCalendarStopped(
  tx: Transaction,
  connectionId: string,
): Promise<void> {
  await withdraw(tx, { subject: { type: "calendar", id: connectionId }, types: [CALENDAR_TYPE] });
}
