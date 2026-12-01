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

import { isLocalDatabaseUrl, localDatabaseUrl } from "../../scripts/local-supabase.ts";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

export default async function setup(project: TestProject): Promise<void> {
  const url = localDatabaseUrl();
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
}
