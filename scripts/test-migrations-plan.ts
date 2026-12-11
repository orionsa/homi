/**
 * Decides what migrate-test does with this pull request's migrations
 * (spec 001, T024: AC-2.3; decision #62).
 *
 * All pull requests share one test database, `homi-test`. When one open pull
 * request adds a migration, `homi-test` gets it, and every other pull request
 * still on an older `main` sees a migration it doesn't have. `supabase db
 * push` refuses that ("Remote migration versions not found in local
 * migrations directory"), so their migrate-test failed although they change
 * nothing in the database.
 *
 * Comparing this branch's migrations with the ones `homi-test` has applied:
 *
 * - `homi-test` has none this branch lacks: push as before (new ones apply;
 *   a failing migration still fails the check).
 * - `homi-test` has some from another pull request and this branch adds none:
 *   skip the push and say so. Nothing of this branch's needs applying.
 * - Both: fail, naming both. Two open pull requests change the database; one
 *   must merge first and the other be updated from `main`.
 *
 * Writes `push=true` or `push=false` to GITHUB_OUTPUT for the next step.
 * Reads DATABASE_URL (set by scripts/test-project-settings.ts), which points
 * at `homi-test` only. Never prints the address.
 *
 * Usage in CI (after scripts/test-project-settings.ts):
 *   node scripts/test-migrations-plan.ts
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { appendFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

export type Plan =
  | { action: "push" }
  | { action: "skip"; fromElsewhere: string[] }
  | { action: "fail"; fromElsewhere: string[]; added: string[] };

/** A migration's version is its file name up to the first "_": "0012_finance.sql" → "0012". */
export function versionOf(fileName: string): string {
  return fileName.split("_")[0] ?? fileName;
}

/** What to do, given this branch's migration versions and the ones `homi-test` has applied. */
export function planTestPush(local: readonly string[], applied: readonly string[]): Plan {
  const fromElsewhere = applied.filter((version) => !local.includes(version)).sort();
  if (fromElsewhere.length === 0) return { action: "push" };
  const added = local.filter((version) => !applied.includes(version)).sort();
  if (added.length === 0) return { action: "skip", fromElsewhere };
  return { action: "fail", fromElsewhere, added };
}

function localVersions(): string[] {
  const folder = fileURLToPath(new URL("../supabase/migrations/", import.meta.url));
  return readdirSync(folder)
    .filter((name) => name.endsWith(".sql"))
    .map(versionOf);
}

async function appliedVersions(databaseUrl: string): Promise<string[]> {
  const sql = postgres(databaseUrl, { max: 1, prepare: false });
  try {
    const rows = await sql<{ version: string }[]>`
      select version from supabase_migrations.schema_migrations`;
    return rows.map((row) => row.version);
  } finally {
    await sql.end();
  }
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  const outputFile = process.env.GITHUB_OUTPUT;
  if (!databaseUrl || !outputFile) {
    throw new Error("DATABASE_URL and GITHUB_OUTPUT must be set: this runs inside migrate-test.");
  }
  const plan = planTestPush(localVersions(), await appliedVersions(databaseUrl));

  if (plan.action === "push") {
    console.log("homi-test has no migrations this branch lacks: applying this branch's.");
  } else if (plan.action === "skip") {
    console.log(
      `homi-test already has migration(s) ${plan.fromElsewhere.join(", ")} from another open ` +
        "pull request, and this branch adds none: nothing to apply.",
    );
  } else {
    console.error(
      `homi-test has migration(s) ${plan.fromElsewhere.join(", ")} from another open pull ` +
        `request, and this branch adds ${plan.added.join(", ")}. Merge one of the two pull ` +
        "requests first, then update the other from main.",
    );
    process.exitCode = 1;
    return;
  }
  appendFileSync(outputFile, `push=${plan.action === "push"}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Couldn't read homi-test's migrations.");
    process.exitCode = 1;
  });
}
