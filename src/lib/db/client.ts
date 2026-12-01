import "server-only";

import { Kysely } from "kysely";
import { PostgresJSDialect } from "kysely-postgres-js";
import postgres from "postgres";

import { parseEnv } from "@/lib/env";

import type { DB } from "./types";

/**
 * The database connection (spec 001, research R2; decision #21).
 *
 * Server code talks to Postgres directly, through Supabase's pooler in
 * transaction mode, using the `postgres` driver and the Kysely query builder.
 * Don't run queries on this object directly: use `withUserTransaction` (or,
 * for scheduled jobs only, `withSystemTransaction`) from ./transaction.ts, so
 * every query runs as the signed-in person with house isolation in force.
 */

export type Database = Kysely<DB>;

export type DbOptions = {
  /** Postgres connection string (DATABASE_URL). */
  connectionString: string;
  /** Largest number of connections this server instance keeps open. */
  max?: number;
};

/** Creates a connection pool. The app uses `getDb()`; tests create their own. */
export function createDb({ connectionString, max = 3 }: DbOptions): Database {
  const client = postgres(connectionString, {
    // A small pool per server instance, reused across requests (R2).
    max,
    // Supabase's pooler in transaction mode lends a real connection only for
    // one transaction at a time, so prepared statements can't be kept (R2).
    prepare: false,
    // Close idle connections after 20 seconds, so sleeping server instances
    // don't hold on to the pooler's connections.
    idle_timeout: 20,
    // Give up connecting after 10 seconds rather than hanging a request.
    connect_timeout: 10,
  });
  return new Kysely<DB>({ dialect: new PostgresJSDialect({ postgres: client }) });
}

// Kept on globalThis so the development server's hot reload reuses one pool
// instead of opening a new one on every code change.
const shared = globalThis as typeof globalThis & { homiDb?: Database };

/** The app's shared connection pool, created on first use from DATABASE_URL. */
export function getDb(): Database {
  shared.homiDb ??= createDb({ connectionString: parseEnv(process.env).DATABASE_URL });
  return shared.homiDb;
}
