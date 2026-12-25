import type { Transaction } from "@/lib/db/transaction";

import { requireAdult } from "../current";
import { endOwnConnection } from "./connect";

/**
 * "Disconnect Google Drive" (spec 011, AC-6.5): Homi forgets the caller's
 * access and stops keeping a spreadsheet up to date. The spreadsheets stay in
 * their Drive. Google isn't asked to revoke anything: that would also end
 * the nightly backup's access (research R4). Without a connection there's
 * nothing to do.
 */
export async function disconnectDrive(tx: Transaction): Promise<void> {
  const { member } = await requireAdult(tx);
  await endOwnConnection(tx, member.id, "disconnected");
}
