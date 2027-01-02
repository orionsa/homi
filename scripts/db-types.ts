/**
 * Generates the database types in src/lib/db/types.ts from the local database
 * (spec 001, research R2), so queries are type-checked against the real tables.
 *
 * Run after adding or changing a migration:
 *   npm run db:start   (once; local Supabase must be running)
 *   npm run db:types
 *
 * Only Homi's own schemas are included, never Supabase's internal ones.
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { localDatabaseUrl } from "./local-supabase.ts";

export const OUT_FILE = "src/lib/db/types.ts";

/** Homi's schemas (data-model.md). Add a module's schema here when it's created. */
export const HOMI_SCHEMAS = [
  "platform",
  "identity",
  "tasks",
  "finance",
  "shopping",
  "documents",
  "notifications",
  "google",
  "assistant",
];

export function codegenArgs(): string[] {
  return [
    "kysely-codegen",
    "--dialect",
    "postgres",
    "--include-pattern",
    `{${HOMI_SCHEMAS.join(",")}}.*`,
    "--out-file",
    OUT_FILE,
  ];
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv = process.env): void {
  const result = spawnSync(command, args, { stdio: "inherit", env });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function main(): void {
  // The connection string is passed through the environment, not the command
  // line, so it never shows up in process listings or logs.
  const env = { ...process.env, DATABASE_URL: localDatabaseUrl() };
  run("npx", codegenArgs(), env);
  run("npx", ["prettier", "--write", "--log-level", "warn", OUT_FILE]);
  console.log(`Database types written to ${OUT_FILE}.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
