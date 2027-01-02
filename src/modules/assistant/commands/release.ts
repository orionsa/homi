import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";

import { refusalsAsAssistantErrors } from "../errors";

/**
 * A member is leaving or being removed (spec 016, AC-5.5): their Telegram
 * account is disconnected and an open question is emptied. Call it before
 * identity's own change, in the same transaction. For the member themself, or an
 * admin of their house; the database checks.
 */
export async function releaseMember(tx: Transaction, memberId: string): Promise<void> {
  const member = z.uuid().parse(memberId);
  await refusalsAsAssistantErrors(() =>
    sql`select assistant.release_member(${member}::uuid)`.execute(tx),
  );
}

/**
 * The caller's house is being deleted: every adult's Telegram account is
 * disconnected. Call it before identity's own change, in the same transaction.
 * For an admin; the database checks. A house restored later starts without links.
 */
export async function releaseHouse(tx: Transaction): Promise<void> {
  await refusalsAsAssistantErrors(() => sql`select assistant.release_house()`.execute(tx));
}

/**
 * Erasing a person's account (AC-5.9), for the account-erasure path only (a
 * system transaction; the database refuses anyone else): their links, messages'
 * records and questions are removed for good, with their audit entries.
 */
export async function eraseMember(tx: Transaction, memberId: string): Promise<void> {
  const member = z.uuid().parse(memberId);
  await sql`select assistant.erase_member(${member}::uuid)`.execute(tx);
}
