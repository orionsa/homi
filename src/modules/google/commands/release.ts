import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";

import { refusalsAsGoogleErrors } from "../errors";

/**
 * A member is leaving or being removed (spec 011, AC-6.3; research R11): Homi
 * forgets their access to Google Drive and stops keeping a spreadsheet up to
 * date. Call it before identity's own change, in the same transaction. For
 * the member themself, or an admin of their house; the database checks.
 */
export async function releaseMember(tx: Transaction, memberId: string): Promise<void> {
  const member = z.uuid().parse(memberId);
  await refusalsAsGoogleErrors(() =>
    sql`select google.release_member(${member}::uuid)`.execute(tx),
  );
}
