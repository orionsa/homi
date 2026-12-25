import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";

/**
 * Erasing a person's account (spec 011, AC-6.4), for the account-erasure path
 * only (a system transaction; the database function refuses anyone else).
 * Their connections, tokens, spreadsheets' records and runs are removed for
 * good, with their audit entries: the constitution's one exception to soft
 * delete. The spreadsheets in their own Google Drive stay.
 */
export async function eraseMember(tx: Transaction, memberId: string): Promise<void> {
  const member = z.uuid().parse(memberId);
  await sql`select google.erase_member(${member}::uuid)`.execute(tx);
}
