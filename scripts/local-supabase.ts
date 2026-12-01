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

/** Reads `supabase status -o env` output (lines like KEY="value") into a map. */
export function parseStatus(statusOutput: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const line of statusOutput.split("\n")) {
    const match = /^([A-Z_]+)=(.*)$/.exec(line.trim());
    if (match?.[1] && match[2] !== undefined) {
      values[match[1]] = match[2].replace(/^"|"$/g, "");
    }
  }
  return values;
}

/** Picks DB_URL out of `supabase status -o env` output. */
export function parseDbUrl(statusOutput: string): string | undefined {
  return parseStatus(statusOutput).DB_URL || undefined;
}

/** The local Supabase's status values. Throws a plain message if it isn't running. */
export function localStatus(): Record<string, string> {
  const result = spawnSync("npx", ["supabase", "status", "-o", "env"], { encoding: "utf8" });
  const status = result.status === 0 ? parseStatus(result.stdout) : {};
  if (!status.DB_URL) {
    throw new Error(
      "Local Supabase isn't running. Start Docker Desktop, then run: npm run db:start",
    );
  }
  return status;
}

/** The local database's connection string. Throws a plain message if it isn't running. */
export function localDatabaseUrl(): string {
  return localStatus().DB_URL as string;
}

/**
 * The app's settings (contracts/environment.md) for running against local
 * Supabase. `jobSecret` is passed in so callers generate a fresh random one.
 * Throws, naming what's missing, if Supabase's sign-in or API isn't running.
 */
export function localAppSettings(
  status: Record<string, string>,
  jobSecret: string,
): Record<string, string> {
  const missing = ["API_URL", "ANON_KEY", "SERVICE_ROLE_KEY", "DB_URL"].filter((k) => !status[k]);
  if (missing.length > 0) {
    throw new Error(
      `Local Supabase is missing ${missing.join(", ")}. Start all of it with: npm run db:start`,
    );
  }
  return {
    HOMI_ENV: "local",
    NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: status.API_URL as string,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: status.ANON_KEY as string,
    DATABASE_URL: status.DB_URL as string,
    SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY as string,
    JOB_SECRET: jobSecret,
  };
}
