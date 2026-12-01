/**
 * Runs once before the integration tests (spec 001, research R18).
 *
 * Integration tests run against local Supabase only. This finds its database,
 * checks it answers, and hands the address to the tests. It refuses any
 * database that isn't on this computer, so the tests can never touch the
 * shared test project or production.
 */
import postgres from "postgres";
import type { TestProject } from "vitest/node";

import { isLocalDatabaseUrl, localStatus } from "../../scripts/local-supabase.ts";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
    /** Local Supabase's API (sign-in and REST), when it's running; empty otherwise. */
    supabaseUrl: string;
    anonKey: string;
    serviceRoleKey: string;
  }
}

export default async function setup(project: TestProject): Promise<void> {
  const status = localStatus();
  const url = status.DB_URL as string;
  if (!isLocalDatabaseUrl(url)) {
    throw new Error("Integration tests only run against local Supabase (127.0.0.1).");
  }
  const client = postgres(url, { max: 1, connect_timeout: 5, onnotice: () => {} });
  try {
    await client`select 1`;
  } catch {
    throw new Error(
      "Can't reach the local database. Start Docker Desktop, then run: npm run db:start",
    );
  } finally {
    await client.end();
  }
  project.provide("databaseUrl", url);
  // Only ever the local API on this computer, like the database.
  const apiUrl = status.API_URL ?? "";
  if (apiUrl && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(apiUrl)) {
    throw new Error("Integration tests only run against local Supabase (127.0.0.1).");
  }
  project.provide("supabaseUrl", apiUrl);
  project.provide("anonKey", status.ANON_KEY ?? "");
  project.provide("serviceRoleKey", status.SERVICE_ROLE_KEY ?? "");
}
