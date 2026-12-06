/**
 * Restores a backup copy into a throwaway local database and checks that
 * nothing is missing (spec 001, T037: AC-6.3; docs/runbooks/restore-backup.md).
 *
 * Takes the folder holding a decrypted, unpacked copy (roles.sql, schema.sql,
 * data.sql, as .github/workflows/backup.yml makes them), then:
 *
 * 1. Starts an empty local Supabase database of its own, `homi-restore` on
 *    port 54432, so the local development database is never touched.
 * 2. Loads the copy into it the way Supabase's restore guide does: roles,
 *    then schema, then data, in one transaction, stopping at the first error.
 * 3. For every table in the copy, compares three row counts: in the copy's
 *    data, in the restored database, and (when SOURCE_DATABASE_URL is set) in
 *    the database the copy came from. Any difference fails the check.
 * 4. Stops the throwaway database and deletes it, even after a failure.
 *
 * The report lists only table names and counts, never data, so it can be
 * attached to a pull request. psql runs inside the database's own Docker
 * container, so nothing needs installing beyond what local development
 * already needs. SOURCE_DATABASE_URL is passed to that container as a
 * setting, never printed or written down.
 *
 * Usage:
 *   npm run backup:verify -- <folder>
 *   (with SOURCE_DATABASE_URL set to compare with production)
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const RESTORE_PROJECT = "homi-restore";
export const RESTORE_PORT = 54432;
const CONTAINER = `supabase_db_${RESTORE_PROJECT}`;
export const COPY_FILES = ["roles.sql", "schema.sql", "data.sql"] as const;

/**
 * How many rows each table has in a copy's data.sql. pg_dump writes every
 * table as `COPY "schema"."table" (...) FROM stdin;`, then one line per row,
 * then a line `\.` (line breaks inside values are written as `\n`), so
 * counting lines is exact. Tables with no rows are listed with 0.
 */
export function copyRowCounts(dataSql: string): Map<string, number> {
  const counts = new Map<string, number>();
  let table: string | null = null;
  for (const line of dataSql.split("\n")) {
    if (table === null) {
      const name = /^COPY ("[^"]+"\."[^"]+") .*FROM stdin;$/.exec(line)?.[1];
      if (name !== undefined) {
        table = name;
        counts.set(name, 0);
      }
    } else if (line === "\\.") {
      table = null;
    } else {
      counts.set(table, counts.get(table)! + 1);
    }
  }
  if (table !== null)
    throw new Error(`data.sql ends in the middle of ${table}: the copy is cut short.`);
  return counts;
}

/** One SQL query listing each table's row count as `table|count` lines. */
export function countQuery(tables: string[]): string {
  return (
    tables
      .map((table) => `select '${table.replaceAll("'", "''")}', count(*) from ${table}`)
      .join("\nunion all\n") + ";"
  );
}

/** Reads psql's `-At -F|` output of countQuery back into a map. */
export function parseCounts(output: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const line of output.split("\n")) {
    if (line.trim() === "") continue;
    const split = line.lastIndexOf("|");
    counts.set(line.slice(0, split), Number(line.slice(split + 1)));
  }
  return counts;
}

export type CountRow = {
  table: string;
  copy: number;
  restored: number | undefined;
  source: number | undefined;
};

/** Every table's three counts, and what doesn't match; no problems means the restore is complete. */
export function compareCounts(
  copy: Map<string, number>,
  restored: Map<string, number>,
  source?: Map<string, number>,
): { rows: CountRow[]; problems: string[] } {
  const rows: CountRow[] = [];
  const problems: string[] = [];
  for (const [table, copyCount] of [...copy].sort(([a], [b]) => a.localeCompare(b))) {
    const row = {
      table,
      copy: copyCount,
      restored: restored.get(table),
      source: source?.get(table),
    };
    rows.push(row);
    if (row.restored !== copyCount) {
      problems.push(
        `${table}: ${copyCount} rows in the copy, ${row.restored ?? "no table"} restored.`,
      );
    }
    if (source && row.source !== row.restored) {
      problems.push(
        `${table}: ${row.source ?? "no table"} rows in the source, ${row.restored ?? "no table"} restored.`,
      );
    }
  }
  return { rows, problems };
}

/** The report: a table of names and counts, plus the verdict. */
export function formatReport(rows: CountRow[], problems: string[], withSource: boolean): string {
  const header = ["Table", "In the copy", "Restored", ...(withSource ? ["Source"] : [])];
  const lines = rows.map((row) => [
    row.table,
    String(row.copy),
    String(row.restored ?? "missing"),
    ...(withSource ? [String(row.source ?? "missing")] : []),
  ]);
  const widths = header.map((title, column) =>
    Math.max(title.length, ...lines.map((line) => (line[column] ?? "").length)),
  );
  const format = (cells: string[]) =>
    cells
      .map((cell, column) =>
        column === 0 ? cell.padEnd(widths[column] ?? 0) : cell.padStart(widths[column] ?? 0),
      )
      .join("  ");
  const total = rows.reduce((sum, row) => sum + row.copy, 0);
  const verdict =
    problems.length === 0
      ? `AC-6.3 restore matches ${withSource ? "source" : "copy"} row counts: ${rows.length} tables, ${total} rows.`
      : `AC-6.3 restore does NOT match:\n${problems.map((problem) => `  ${problem}`).join("\n")}`;
  return [format(header), ...lines.map(format), "", verdict].join("\n");
}

/** The Postgres major version the project uses (supabase/config.toml), so the restore matches production. */
function postgresMajorVersion(): number {
  const match = /^major_version\s*=\s*(\d+)/m.exec(readFileSync("supabase/config.toml", "utf8"));
  if (!match) throw new Error("supabase/config.toml has no [db] major_version.");
  return Number(match[1]);
}

function run(command: string, args: string[], input?: string, env?: NodeJS.ProcessEnv): string {
  return execFileSync(command, args, {
    input,
    env: env ?? process.env,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "inherit"],
    maxBuffer: 1024 * 1024 * 1024,
  });
}

function stopRestoreDatabase(): void {
  run("npx", ["supabase", "stop", "--project-id", RESTORE_PROJECT, "--no-backup"]);
}

/** psql inside the throwaway database's container, as its owner. */
function restorePsql(args: string[], input: string): string {
  return run(
    "docker",
    [
      "exec",
      "-i",
      "-e",
      "PGPASSWORD=postgres",
      CONTAINER,
      "psql",
      "-h",
      "127.0.0.1",
      "-U",
      "postgres",
      ...args,
    ],
    input,
  );
}

/** psql inside the same container, connected to the source database. */
function sourcePsql(args: string[], input: string): string {
  // `-e SOURCE_DATABASE_URL` hands the value over without putting it in a command line.
  return run(
    "docker",
    [
      "exec",
      "-i",
      "-e",
      "SOURCE_DATABASE_URL",
      CONTAINER,
      "sh",
      "-c",
      `exec psql "$SOURCE_DATABASE_URL" ${args.join(" ")}`,
    ],
    input,
  );
}

function main(): void {
  const folder = process.argv[2];
  if (!folder || !COPY_FILES.every((file) => existsSync(join(folder, file)))) {
    console.error(`Usage: npm run backup:verify -- <folder holding ${COPY_FILES.join(", ")}>`);
    process.exitCode = 1;
    return;
  }
  const withSource = Boolean(process.env.SOURCE_DATABASE_URL);
  const read = (file: (typeof COPY_FILES)[number]) => readFileSync(join(folder, file), "utf8");
  const [roles, schema, data] = [read("roles.sql"), read("schema.sql"), read("data.sql")];
  const copy = copyRowCounts(data);

  const project = mkdtempSync(join(tmpdir(), "homi-restore-"));
  mkdirSync(join(project, "supabase"));
  writeFileSync(
    join(project, "supabase", "config.toml"),
    `project_id = "${RESTORE_PROJECT}"\n\n[db]\nport = ${RESTORE_PORT}\nshadow_port = ${RESTORE_PORT - 2}\nmajor_version = ${postgresMajorVersion()}\n`,
  );

  try {
    console.log("Starting an empty throwaway database (homi-restore)…");
    stopRestoreDatabase(); // in case an earlier run was interrupted
    run("npx", ["supabase", "db", "start", "--workdir", project]);

    console.log("Restoring the copy: roles, schema, data…");
    restorePsql(
      ["-d", "postgres", "--single-transaction", "-v", "ON_ERROR_STOP=1", "-q", "-o", "/dev/null"],
      `${roles}\n${schema}\nSET session_replication_role = replica;\n${data}\n`,
    );

    console.log("Counting rows…");
    const query = countQuery([...copy.keys()]);
    const restored = parseCounts(restorePsql(["-d", "postgres", "-At", "-F|"], query));
    const source = withSource ? parseCounts(sourcePsql(["-At", "-F'|'"], query)) : undefined;

    const { rows, problems } = compareCounts(copy, restored, source);
    console.log(`\n${formatReport(rows, problems, withSource)}`);
    if (!withSource) {
      console.log("(No SOURCE_DATABASE_URL set, so the source database wasn't compared.)");
    }
    if (problems.length > 0) process.exitCode = 1;
  } finally {
    console.log("\nDeleting the throwaway database…");
    stopRestoreDatabase();
    rmSync(project, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
