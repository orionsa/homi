import "server-only";

import { createHash } from "node:crypto";

import { sql } from "kysely";

import type { Database } from "@/lib/db/client";
import { withVisitorTransaction } from "@/lib/db/transaction";

/**
 * Homi's limit on failed password sign-ins (spec 001, T031, AC-7.8, FR-048;
 * decision #44).
 *
 * After FAILURE_LIMIT failed password sign-ins for one email within
 * WINDOW_MINUTES, further attempts for that email are refused, even with
 * the right password, until those failures are WINDOW_MINUTES old. The
 * numbers live in migration 0005_sign_in_limit.sql; these copies are for
 * messages and tests.
 *
 * Supabase has its own limit too, but it counts the address of whoever calls
 * it, which is Homi's server on Vercel, not the person signing in, so it
 * can't protect one account (decision #44).
 *
 * Only a hash of the email reaches the database. Unknown emails are counted
 * like real ones, so the limit never reveals who has an account (FR-006).
 * Runs as a signed-out visitor, which can only call the two functions it
 * needs.
 */
export const FAILURE_LIMIT = 5;
export const WINDOW_MINUTES = 15;

/** SHA-256 of the trimmed, lower-cased email, as 64 hex characters. */
export function emailHash(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

/** Whether password sign-in for this email is refused right now. `db` is only passed by tests. */
export async function isSignInBlocked(email: string, db?: Database): Promise<boolean> {
  return withVisitorTransaction(async (tx) => {
    const { rows } = await sql<{ blocked: boolean }>`
      select platform.sign_in_blocked(${emailHash(email)}) as blocked`.execute(tx);
    return rows[0]?.blocked === true;
  }, db);
}

/** Records one failed password sign-in for this email. `db` is only passed by tests. */
export async function recordFailedSignIn(email: string, db?: Database): Promise<void> {
  await withVisitorTransaction(async (tx) => {
    await sql`select platform.record_sign_in_failure(${emailHash(email)})`.execute(tx);
  }, db);
}
