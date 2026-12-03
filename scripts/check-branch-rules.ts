/**
 * FR-051: `main` accepts changes only through pull requests with every check
 * passing (spec 001, T023).
 *
 * Reads the rules GitHub actually applies to `main` and fails if any of these
 * is missing (docs/runbooks/accounts-setup.md, part 1.5):
 * - a pull request is required;
 * - status checks are required, including "Manual test checklist";
 * - force pushes are blocked.
 *
 * While the repository is private, GitHub's free plan neither enforces nor
 * shows rules, so the check passes with a note (product owner, 2026-12-03).
 * The rules are created when going public (accounts-setup.md, part 7).
 *
 * Read-only: uses the workflow's own GITHUB_TOKEN with read permission.
 * Usage in CI: GITHUB_TOKEN=… GITHUB_REPOSITORY=owner/name node scripts/check-branch-rules.ts
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { fileURLToPath } from "node:url";
import { z } from "zod";

/** The check that stands in for the owner's review (constitution IV). */
export const REQUIRED_CHECK = "Manual test checklist";

const ruleSchema = z.object({
  type: z.string(),
  parameters: z
    .object({
      required_status_checks: z.array(z.object({ context: z.string() })).optional(),
    })
    .optional(),
});
export type Rule = z.infer<typeof ruleSchema>;

export type BranchRulesResult =
  | { status: "pass" }
  | { status: "skipped"; reason: string }
  | { status: "fail"; problems: string[] };

export function checkBranchRules(repo: { private: boolean }, rules: Rule[]): BranchRulesResult {
  if (repo.private) {
    return {
      status: "skipped",
      reason:
        "The repository is private: on GitHub's free plan, rules for main are neither " +
        "enforced nor readable. Create them when going public (accounts-setup.md, part 7).",
    };
  }

  const problems: string[] = [];
  const has = (type: string) => rules.some((rule) => rule.type === type);

  if (!has("pull_request")) {
    problems.push('"Require a pull request before merging" is off.');
  }
  const checks = rules
    .filter((rule) => rule.type === "required_status_checks")
    .flatMap((rule) => rule.parameters?.required_status_checks ?? [])
    .map((check) => check.context);
  if (checks.length === 0) {
    problems.push('"Require status checks to pass" is off or lists no checks.');
  } else if (!checks.includes(REQUIRED_CHECK)) {
    problems.push(`The required status checks don't include "${REQUIRED_CHECK}".`);
  }
  if (!has("non_fast_forward")) {
    problems.push('"Block force pushes" is off.');
  }

  return problems.length === 0 ? { status: "pass" } : { status: "fail", problems };
}

async function githubGet(path: string, token: string): Promise<unknown> {
  const response = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (!response.ok) throw new Error(`GitHub API ${path} answered ${response.status}.`);
  return response.json();
}

async function main(): Promise<void> {
  const token = process.env.GITHUB_TOKEN;
  const repository = process.env.GITHUB_REPOSITORY;
  if (!token || !repository) {
    throw new Error("GITHUB_TOKEN and GITHUB_REPOSITORY must be set (GitHub Actions sets both).");
  }

  const repo = z
    .object({ private: z.boolean() })
    .parse(await githubGet(`/repos/${repository}`, token));
  const rules = repo.private
    ? []
    : z.array(ruleSchema).parse(await githubGet(`/repos/${repository}/rules/branches/main`, token));

  const result = checkBranchRules(repo, rules);
  if (result.status === "skipped") {
    console.log(`::notice title=Branch rules not checked::${result.reason}`);
    console.log(result.reason);
    return;
  }
  if (result.status === "fail") {
    console.error("The rules for main are incomplete (accounts-setup.md, part 1.5):");
    for (const problem of result.problems) console.error(`  - ${problem}`);
    process.exitCode = 1;
    return;
  }
  console.log("main requires pull requests and passing checks, and blocks force pushes.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "The check failed.");
    process.exitCode = 1;
  });
}
