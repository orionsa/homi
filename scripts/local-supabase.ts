/**
 * Reads connection details of the local Supabase started by `npm run db:start`.
 *
 * The values come from `supabase status`, so they're never written into the
 * repository. Only the database address is returned; the keys that the
 * command also prints are ignored and never logged.
 *
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { spawnSync } from "node:child_process";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

/** True when a Postgres connection string points at this computer. */
export function isLocalDatabaseUrl(url: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** Picks DB_URL out of `supabase status -o env` output (lines like KEY="value"). */
export function parseDbUrl(statusOutput: string): string | undefined {
  const line = statusOutput.split("\n").find((l) => l.startsWith("DB_URL="));
  return line?.slice("DB_URL=".length).replace(/^"|"$/g, "") || undefined;
}

/** The local database's connection string. Throws a plain message if it isn't running. */
export function localDatabaseUrl(): string {
  const result = spawnSync("npx", ["supabase", "status", "-o", "env"], { encoding: "utf8" });
  const url = result.status === 0 ? parseDbUrl(result.stdout) : undefined;
  if (!url) {
    throw new Error(
      "Local Supabase isn't running. Start Docker Desktop, then run: npm run db:start",
    );
  }
  return url;
}
