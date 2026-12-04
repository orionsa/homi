import "server-only";

import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

/**
 * The `heartbeat` job (spec 001, T026; research R16).
 *
 * Does no work of its own: running it proves that Supabase Cron reaches the
 * app, the app accepts the job secret, and the app reaches the database. The
 * runner records each run in `platform.job_runs`, and the database activity
 * every 10 minutes keeps the free Supabase projects from pausing.
 */
export async function heartbeat(tx: Transaction): Promise<void> {
  await sql`select 1`.execute(tx);
}
