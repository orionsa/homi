/**
 * Lets a night pass for the Google spreadsheets kept up to date (spec 011,
 * T011), so the nightly refresh can be tried without waiting for one:
 *
 *   npm run google:next-night
 *   npm run job -- google-sheets-refresh
 *
 * It moves their last refresh, and every earlier try, back by a day. Running
 * both three times is three nights. Only on this computer's own database:
 * any other is refused. Written in plain TypeScript that Node 24 runs
 * directly (no build step).
 */
import { fileURLToPath } from "node:url";
import postgres from "postgres";

import { isLocalDatabaseUrl } from "./local-supabase.ts";

/** The database to change, or a plain-language problem. */
export function localDatabase(env: Record<string, string | undefined>): URL | string {
  if (!env.DATABASE_URL) {
    return "DATABASE_URL is missing from .env.local (run npm run setup:local).";
  }
  if (env.HOMI_ENV !== "local" || !isLocalDatabaseUrl(env.DATABASE_URL)) {
    return "This only works on the local database, and .env.local points at another one.";
  }
  return new URL(env.DATABASE_URL);
}

/** Moves the kept spreadsheets' times back by a day. Returns how many there are. */
export async function letANightPass(sql: postgres.TransactionSql): Promise<number> {
  const kept = await sql<{ id: string }[]>`
    update google.spreadsheets set last_refreshed_at = last_refreshed_at - interval '1 day'
    where keep_up_to_date and deleted_at is null returning id`;
  const ids = kept.map((row) => row.id);
  await sql`
    update google.export_runs
    set started_at = started_at - interval '1 day', finished_at = finished_at - interval '1 day'
    where spreadsheet_id = any(${ids}::uuid[]) and kind = 'refresh'`;
  return kept.length;
}

async function main(): Promise<void> {
  const database = localDatabase(process.env);
  if (typeof database === "string") {
    console.error(database);
    process.exitCode = 1;
    return;
  }
  const sql = postgres(database.href, { max: 1, onnotice: () => {} });
  try {
    const count = await sql.begin((tx) => letANightPass(tx));
    console.log(
      count === 0
        ? 'No spreadsheet is kept up to date. Turn on "Keep it up to date" first.'
        : `A night has passed for ${count} spreadsheet(s). Now run: npm run job -- google-sheets-refresh`,
    );
  } finally {
    await sql.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
