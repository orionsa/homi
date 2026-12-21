import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { idSchema } from "../schemas";

/**
 * Erasing a person's account (spec 010, AC-8.5; research R10), for the
 * account-erasure path only (a system transaction; the database function
 * `documents.erase_member` refuses anyone else). The documents that were
 * theirs are removed for good, with the snoozes on them and their own
 * snoozes, and the audit entries of all of them: the constitution's one
 * exception to soft delete. Renewal tasks stay, under tasks' own erasure
 * rules.
 *
 * @returns every file path those documents ever had (current, from the audit
 * log, and every object stored under each document's folder), for the caller
 * to delete from the `documents` bucket with the service role.
 */
export async function eraseMember(
  tx: Transaction,
  memberId: string,
): Promise<{ filePaths: string[] }> {
  const member = idSchema.parse(memberId);
  const { rows } = await sql<{ paths: string[] }>`
    select documents.erase_member(${member}::uuid) as paths`.execute(tx);
  return { filePaths: rows[0]?.paths ?? [] };
}
