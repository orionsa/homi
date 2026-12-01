/**
 * The privileged-key check (spec 001, FR-050; constitution VIII).
 *
 * SUPABASE_SERVICE_ROLE_KEY gives full database access and skips the house
 * isolation rules, so it may be used only by scheduled jobs and the test-data
 * seed script, never in the browser or while handling a signed-in person's
 * request. This check fails when:
 *   1. app code outside the allowed places mentions the key, or
 *   2. any browser-visible setting (a NEXT_PUBLIC_ name) looks like a secret,
 *      for example NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY.
 *
 * Usage: npm run check:privileged-key
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PRIVILEGED_KEY = "SUPABASE_SERVICE_ROLE_KEY";

/** Where the key may appear. Folders end with "/"; anything else is one file. */
export const ALLOWED_PLACES = [
  "src/lib/jobs/", // scheduled jobs
  "src/lib/db/transaction.ts", // withSystemTransaction, called only by jobs
  "src/lib/env.ts", // declares and validates the setting; doesn't use it
  "scripts/", // seed script and these checks (never run in production)
];

/** Files and folders the check reads. Everything the app or its build can load. */
export const SCANNED_PLACES = ["src/", "next.config.ts", ".env.example", ".github/workflows/"];

const CODE_FILE = /\.(ts|tsx|js|jsx|mjs|cjs|json|ya?ml|env|example)$|^\.env/;

// A browser-visible name that suggests a secret. Built from parts so that this
// file doesn't trip its own check.
const PUBLIC_PREFIX = "NEXT_" + "PUBLIC_";
const PUBLIC_SECRET_NAME = new RegExp(
  `\\b${PUBLIC_PREFIX}\\w*(SERVICE_ROLE|SECRET|PASSWORD|PRIVATE|DATABASE_URL)\\w*`,
  "g",
);

export type SourceFile = { path: string; content: string };

const TEST_FILE = /\.test\.(ts|tsx)$/;

/** Code that ships with the app. Tests, settings examples and CI files don't. */
function isAppCode(filePath: string): boolean {
  if (TEST_FILE.test(filePath)) return false;
  return filePath.startsWith("src/") || filePath === "next.config.ts";
}

function isAllowed(filePath: string): boolean {
  return ALLOWED_PLACES.some((place) =>
    place.endsWith("/") ? filePath.startsWith(place) : filePath === place,
  );
}

/** Returns one plain-language problem per offending line; empty when all is well. */
export function findPrivilegedKeyProblems(files: SourceFile[]): string[] {
  const problems: string[] = [];
  for (const file of files) {
    const lines = file.content.split(/\r?\n/);
    lines.forEach((line, index) => {
      const where = `${file.path}:${index + 1}`;
      for (const match of line.matchAll(PUBLIC_SECRET_NAME)) {
        problems.push(
          `${where}: ${match[0]} would be sent to the browser. Secrets must never have the ${PUBLIC_PREFIX} prefix.`,
        );
      }
      if (line.includes(PRIVILEGED_KEY) && isAppCode(file.path) && !isAllowed(file.path)) {
        problems.push(
          `${where}: uses ${PRIVILEGED_KEY}, which is allowed only in scheduled jobs (src/lib/jobs/), withSystemTransaction (src/lib/db/transaction.ts) and scripts/.`,
        );
      }
    });
  }
  return problems;
}

function listFiles(root: string, place: string): string[] {
  const absolute = path.join(root, place);
  let stats;
  try {
    stats = statSync(absolute);
  } catch {
    return []; // not created yet
  }
  if (stats.isFile()) return [place];
  return readdirSync(absolute, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && CODE_FILE.test(entry.name))
    .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)))
    .map((relative) => relative.split(path.sep).join("/"));
}

export function readScannedFiles(root: string): SourceFile[] {
  return SCANNED_PLACES.flatMap((place) => listFiles(root, place)).map((filePath) => ({
    path: filePath,
    content: readFileSync(path.join(root, filePath), "utf8"),
  }));
}

function main(): void {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const files = readScannedFiles(root);
  const problems = findPrivilegedKeyProblems(files);
  if (problems.length === 0) {
    console.log(`Privileged key check passed (${files.length} files read).`);
    return;
  }
  console.error("Privileged key check failed:");
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
