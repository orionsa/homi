/**
 * Checks for the nightly backup (spec 001, T036: AC-6.1, AC-6.4), run by
 * .github/workflows/backup.yml and its unit tests.
 *
 * `node scripts/check-backup.ts` (the backup's first step, before anything
 * touches production) checks:
 *
 * 1. The workflow file:
 *    - AC-6.1: nothing is uploaded or cached as a build output
 *      (`upload-artifact`, `actions/cache`, `cache:`), and nothing turns on
 *      detailed logging (`set -x`, `--verbose`, `-v`), so no copy reaches
 *      GitHub's artifacts or the log.
 *    - AC-6.4: no failure is hidden: no `continue-on-error`, `|| true`,
 *      `|| :`, `|| exit 0` or `set +e`, and every step runs in bash with
 *      "stop on any error" (`shell: bash`), so a failure fails the run and
 *      GitHub emails the owner.
 *    - It runs nightly at 00:30 UTC and can be run by hand.
 * 2. The settings the job runs with: the owner's public key
 *    (BACKUP_AGE_PUBLIC_KEY) and the Drive connection (BACKUP_RCLONE_CONFIG)
 *    look right, and the production project reference is set and isn't the
 *    test project's. Never prints a value.
 *
 * `node scripts/check-backup.ts leftovers <folder>...` (the last step, run
 * even after a failure) fails if any database dump, backup copy or Drive
 * connection file is left in those folders (AC-6.1).
 *
 * Comments and step names in the workflow are ignored, so they may explain
 * what the job doesn't do. Written in plain TypeScript that Node 24 runs
 * directly (no build step).
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const WORKFLOW_PATH = ".github/workflows/backup.yml";

/**
 * The workflow's lines that do something: without comments (whole-line or
 * trailing `# ...`) and without `name:` labels, which only describe a step.
 */
function codeLines(workflow: string): string[] {
  return workflow
    .split("\n")
    .map((line) => line.replace(/(^|\s)#.*$/, "").trimEnd())
    .filter((line) => line.trim() !== "" && !/^\s*(-\s+)?name:/.test(line));
}

const BUILD_OUTPUTS = [/upload-artifact/, /actions\/cache/, /^\s*cache:/];
const DETAILED_LOGS = [/set\s+-[a-z]*x/, /--verbose/, /\s-v{1,3}(\s|$)/];
const HIDDEN_FAILURES = [
  /continue-on-error/,
  /\|\|\s*true\b/,
  /\|\|\s*:/,
  /\|\|\s*exit\s+0\b/,
  /set\s+\+e/,
  /set\s+\+o\s+pipefail/,
];

/** Problems with the workflow file; an empty list means it's safe. */
export function checkWorkflow(workflow: string): string[] {
  const lines = codeLines(workflow);
  const problems: string[] = [];

  for (const line of lines) {
    const code = line.trim();
    if (BUILD_OUTPUTS.some((pattern) => pattern.test(line))) {
      problems.push(`AC-6.1: the workflow saves a build output: "${code}".`);
    }
    if (DETAILED_LOGS.some((pattern) => pattern.test(line))) {
      problems.push(`AC-6.1: the workflow turns on detailed logging: "${code}".`);
    }
    if (HIDDEN_FAILURES.some((pattern) => pattern.test(line))) {
      problems.push(`AC-6.4: the workflow hides a failure: "${code}".`);
    }
  }

  const text = lines.join("\n");
  if (!/^defaults:\n\s+run:\n\s+shell:\s*bash$/m.test(text)) {
    problems.push(
      "AC-6.4: every step must run in bash, which stops on any error (defaults: run: shell: bash).",
    );
  }
  if (!/^\s+-\s+cron:\s*["']30 0 \* \* \*["']$/m.test(text)) {
    problems.push('The workflow must run nightly at 00:30 UTC (cron: "30 0 * * *").');
  }
  if (!/^\s+workflow_dispatch:/m.test(text)) {
    problems.push("The workflow must be possible to run by hand (workflow_dispatch).");
  }
  return problems;
}

/**
 * An age public key, in bech32 letters and digits: a post-quantum one
 * ("age1pq1" and 1952 more; what `age-keygen` makes since age 1.4), or a
 * classic one ("age1" and 58 more). age 1.3 and later encrypt to both.
 */
const AGE_PUBLIC_KEY = /^age1(pq1[02-9ac-hj-np-z]{1952}|[02-9ac-hj-np-z]{58})$/;

/** Problems with the job's settings; an empty list means they're right. */
export function checkSettings(env: Record<string, string | undefined>): string[] {
  const problems: string[] = [];

  const publicKey = (env.BACKUP_AGE_PUBLIC_KEY ?? "").trim();
  if (publicKey === "") {
    problems.push("The variable BACKUP_AGE_PUBLIC_KEY is missing (accounts-setup.md, part 6.1).");
  } else if (!AGE_PUBLIC_KEY.test(publicKey)) {
    problems.push(
      "BACKUP_AGE_PUBLIC_KEY isn't an age public key (it starts with age1; accounts-setup.md, part 6.1).",
    );
  }

  const drive = env.BACKUP_RCLONE_CONFIG ?? "";
  if (drive.trim() === "") {
    problems.push("The secret BACKUP_RCLONE_CONFIG is missing (accounts-setup.md, part 6.2).");
  } else {
    if (!/^\[homi-drive\]$/m.test(drive) || !/^type\s*=\s*drive$/m.test(drive)) {
      problems.push(
        "BACKUP_RCLONE_CONFIG must be the whole [homi-drive] section, with type = drive (accounts-setup.md, part 6.2).",
      );
    }
    if (!/^scope\s*=\s*drive\.file$/m.test(drive)) {
      problems.push(
        "BACKUP_RCLONE_CONFIG must use scope = drive.file, so the job only sees its own files.",
      );
    }
    if (!/^token\s*=\s*\{/m.test(drive)) {
      problems.push("BACKUP_RCLONE_CONFIG has no token: finish `rclone config` first.");
    }
  }

  const prodRef = env.SUPABASE_PROD_PROJECT_REF ?? "";
  if (prodRef === "") {
    problems.push("SUPABASE_PROD_PROJECT_REF is missing (accounts-setup.md, part 8).");
  } else if (prodRef === env.SUPABASE_TEST_PROJECT_REF) {
    problems.push("SUPABASE_PROD_PROJECT_REF is the test project's reference.");
  }
  return problems;
}

/** A file that holds data or the Drive connection, and must not outlive the run. */
function mustNotRemain(name: string): boolean {
  return (
    name.endsWith(".sql") ||
    name.endsWith(".dump") ||
    name.startsWith("homi-prod-") ||
    name === "rclone.conf"
  );
}

/**
 * The files git tracks in this folder, as full paths (the repository's own
 * files, such as migrations, which end in .sql too). Empty if it isn't a
 * git checkout.
 */
export function trackedFiles(folder: string): Set<string> {
  try {
    const listing = execFileSync("git", ["-C", folder, "ls-files", "-z"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return new Set(
      listing
        .split("\0")
        .filter((path) => path !== "")
        .map((path) => resolve(folder, path)),
    );
  } catch {
    return new Set();
  }
}

/**
 * Files under these folders that must not remain after a backup run
 * (AC-6.1): dumps, backup copies and the Drive connection, other than files
 * the repository itself holds.
 */
export function findLeftovers(folders: string[]): string[] {
  const found: string[] = [];
  for (const folder of folders) {
    const tracked = trackedFiles(folder);
    const walk = (current: string) => {
      for (const entry of readdirSync(current, { withFileTypes: true })) {
        const path = resolve(current, entry.name);
        if (entry.isDirectory()) {
          // Installed packages and git's own files never hold a dump.
          if (entry.name !== "node_modules" && entry.name !== ".git") walk(path);
        } else if (mustNotRemain(entry.name) && !tracked.has(path)) {
          found.push(path);
        }
      }
    };
    walk(resolve(folder));
  }
  return found;
}

function main(): void {
  const [mode, ...folders] = process.argv.slice(2);

  if (mode === "leftovers") {
    const leftovers = findLeftovers(folders);
    if (leftovers.length > 0) {
      for (const path of leftovers) console.error(`  Left behind: ${path}`);
      console.error("AC-6.1: a copy or the Drive connection was left on the runner.");
      process.exitCode = 1;
      return;
    }
    console.log("No copy of the data was left behind.");
    return;
  }

  const problems = [
    ...checkWorkflow(readFileSync(WORKFLOW_PATH, "utf8")),
    ...checkSettings(process.env),
  ];
  if (problems.length > 0) {
    for (const problem of problems) console.error(`  ${problem}`);
    console.error("Stopped before touching production.");
    process.exitCode = 1;
    return;
  }
  console.log("The backup workflow and its settings are in order.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
