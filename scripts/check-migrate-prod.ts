/**
 * AC-2.7: the production migration never seeds (spec 001, T025).
 *
 * Runs as the first step of .github/workflows/migrate-prod.yml, before
 * anything touches production. It checks two things and fails if either is
 * wrong:
 *
 * 1. The workflow file itself: no step mentions the seed (`npm run seed`,
 *    scripts/seed.ts, `--include-seed`, `db reset`), HOMI_ENV is set to
 *    `production`, and migrations go to the production project only.
 * 2. The settings the job runs with: HOMI_ENV is `production`, and the
 *    production project reference is set and isn't the test project's.
 *
 * Comments and step names in the workflow are ignored, so they may explain
 * what the job doesn't do. Prints no secret: project references are public identifiers.
 *
 * Usage in CI:
 *   node scripts/check-migrate-prod.ts
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const WORKFLOW_PATH = ".github/workflows/migrate-prod.yml";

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

/** Problems with the workflow file; an empty list means it's safe. */
export function checkWorkflow(workflow: string): string[] {
  const lines = codeLines(workflow);
  const problems: string[] = [];

  for (const line of lines) {
    if (/seed|db\s+reset|db:reset/i.test(line)) {
      problems.push(`The workflow mentions seeding: "${line.trim()}".`);
    }
    if (/SUPABASE_TEST_DB_PASSWORD|TEST_USER_PASSWORD/.test(line)) {
      problems.push(`The workflow uses a test-project secret: "${line.trim()}".`);
    }
  }
  if (!lines.some((line) => /^\s*HOMI_ENV:\s*["']?production["']?\s*$/.test(line))) {
    problems.push("The workflow doesn't set HOMI_ENV to production.");
  }

  const pushes = lines.filter((line) => /supabase\s+db\s+push/.test(line));
  if (pushes.length === 0) {
    problems.push("The workflow has no `supabase db push` step.");
  }
  const pushText = lines.join("\n");
  if (!pushText.includes('--remote="$SUPABASE_PROD_PROJECT_REF"')) {
    problems.push('`supabase db push` must target --remote="$SUPABASE_PROD_PROJECT_REF".');
  }
  if (/--remote="?\$\{?SUPABASE_TEST_PROJECT_REF/.test(pushText)) {
    problems.push("The workflow pushes migrations to the test project.");
  }
  return problems;
}

/** Problems with the job's settings; an empty list means they're right. */
export function checkSettings(env: Record<string, string | undefined>): string[] {
  const problems: string[] = [];
  if (env.HOMI_ENV !== "production") {
    problems.push("HOMI_ENV must be production.");
  }
  const prodRef = env.SUPABASE_PROD_PROJECT_REF ?? "";
  if (prodRef === "") {
    problems.push("SUPABASE_PROD_PROJECT_REF is missing (accounts-setup.md, part 8).");
  } else if (prodRef === env.SUPABASE_TEST_PROJECT_REF) {
    problems.push("SUPABASE_PROD_PROJECT_REF is the test project's reference.");
  }
  return problems;
}

function main(): void {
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
  console.log("The production migration never seeds, and targets the production project only.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
