import "server-only";

import { sql, type Transaction as KyselyTransaction } from "kysely";
import { z } from "zod";

import { getDb, type Database } from "./client";
import type { DB } from "./types";

/**
 * Database transactions (spec 001, research R2; decision #21).
 *
 * Every request that reads or writes data runs inside exactly one transaction.
 * Module functions receive that transaction (`tx`) and pass it on, so a change
 * that spans two modules commits or rolls back as one.
 *
 * At its start, the transaction takes on an identity, the way Supabase's own
 * API does: a database role plus "claims" describing who is asking. Row Level
 * Security rules and `auth.uid()` read these, so house isolation is enforced by
 * the database itself. Both settings are "local": they end with the
 * transaction, so the next request that borrows the same pooled connection
 * starts clean.
 */

export type Transaction = KyselyTransaction<DB>;

/** The signed-in person, as confirmed by Supabase sign-in. */
export const signedInUserSchema = z.object({
  /** Supabase auth user id (`auth.users.id`). */
  id: z.uuid(),
  email: z.email().nullable().optional(),
});

export type SignedInUser = z.infer<typeof signedInUserSchema>;

async function runAs<T>(
  db: Database,
  role: "anon" | "authenticated" | "service_role",
  claims: Record<string, unknown>,
  fn: (tx: Transaction) => Promise<T>,
  isolation: "read committed" | "repeatable read" = "read committed",
): Promise<T> {
  return db
    .transaction()
    .setIsolationLevel(isolation)
    .execute(async (tx) => {
      // `true` makes each setting local to this transaction.
      await sql`select
      set_config('role', ${role}, true),
      set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)`.execute(tx);
      return fn(tx);
    });
}

/**
 * Runs `fn` in one transaction as the signed-in person: database role
 * `authenticated`, with their id and email as claims. If `fn` throws, every
 * write it made is undone. `db` is only passed by tests.
 */
export async function withUserTransaction<T>(
  user: SignedInUser,
  fn: (tx: Transaction) => Promise<T>,
  db: Database = getDb(),
): Promise<T> {
  const { id, email } = signedInUserSchema.parse(user);
  const claims = { sub: id, email: email ?? null, role: "authenticated", aud: "authenticated" };
  return runAs(db, "authenticated", claims, fn);
}

/**
 * As `withUserTransaction`, but every query in it sees the data as it was at
 * the first one (Postgres's "repeatable read"). For reading many things that
 * must agree, such as a month's rows and its totals (spec 011), while others
 * may be changing them. For reads: a write here can be refused.
 */
export async function withUserSnapshot<T>(
  user: SignedInUser,
  fn: (tx: Transaction) => Promise<T>,
  db: Database = getDb(),
): Promise<T> {
  const { id, email } = signedInUserSchema.parse(user);
  const claims = { sub: id, email: email ?? null, role: "authenticated", aud: "authenticated" };
  return runAs(db, "authenticated", claims, fn, "repeatable read");
}

/**
 * Runs `fn` in one transaction as a signed-out visitor: database role `anon`,
 * Supabase's least-privileged role. It can read
 * one row of one Homi table, the `look` release switch (spec 012, migration
 * 0044; read by src/lib/look.ts), and write none; otherwise it can only call the few functions granted
 * to it, such as the sign-in limit's (src/lib/sign-in-limit.ts). `db` is only passed by tests.
 */
export async function withVisitorTransaction<T>(
  fn: (tx: Transaction) => Promise<T>,
  db: Database = getDb(),
): Promise<T> {
  return runAs(db, "anon", { role: "anon" }, fn);
}

/**
 * Runs `fn` in one transaction with full access (database role
 * `service_role`, which skips house isolation). Only for scheduled jobs in
 * src/lib/jobs/; never while handling a signed-in person's request (FR-050).
 * `db` is only passed by tests.
 */
export async function withSystemTransaction<T>(
  fn: (tx: Transaction) => Promise<T>,
  db: Database = getDb(),
): Promise<T> {
  return runAs(db, "service_role", { role: "service_role" }, fn);
}
