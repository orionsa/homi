/**
 * The secret scan (spec 001, AC-7.1, AC-7.2): runs gitleaks over every commit.
 *
 * In CI it always runs, and a missing gitleaks is a failure. On your own
 * computer gitleaks is optional: without it the scan is skipped with a note,
 * and the `secrets` check on the pull request still catches anything pushed.
 *
 * Usage: npm run check:secrets
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const GITLEAKS_ARGS = [
  "git",
  ".",
  "--config",
  ".gitleaks.toml",
  "--redact",
  "--no-banner",
  "--verbose",
];

export type Plan = "scan" | "skip" | "fail";

/** What to do, given whether gitleaks is installed and whether we're in CI. */
export function planSecretScan(installed: boolean, inCi: boolean): Plan {
  if (installed) return "scan";
  return inCi ? "fail" : "skip";
}

function main(): void {
  const gitleaks = process.env.GITLEAKS_BIN ?? "gitleaks";
  const installed = spawnSync(gitleaks, ["version"], { stdio: "ignore" }).status === 0;
  const plan = planSecretScan(installed, Boolean(process.env.CI));

  if (plan === "skip") {
    console.warn(
      "Secret scan skipped: gitleaks isn't installed on this computer (optional locally).\n" +
        "The `secrets` check runs it on every pull request.",
    );
    return;
  }
  if (plan === "fail") {
    console.error("gitleaks isn't installed, and CI must always run the secret scan.");
    process.exitCode = 1;
    return;
  }
  const result = spawnSync(gitleaks, GITLEAKS_ARGS, { stdio: "inherit" });
  process.exitCode = result.status ?? 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
