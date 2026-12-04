/**
 * The "Sync test branch" workflow (decisions #41 and #42) moves `test` to each
 * merged `main` commit, then asks Vercel to build it through a deploy hook,
 * for the fixed test address. It holds write access to the repository, so
 * these tests keep it narrow: it runs only from `main`, only ever moves
 * `test`, runs no project code and uses no secret but the deploy hook.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const WORKFLOW_PATH = ".github/workflows/sync-test-branch.yml";
const workflow = readFileSync(WORKFLOW_PATH, "utf8");

/** The workflow's lines that do something: without comments or blank lines. */
const lines = workflow
  .split("\n")
  .map((line) => line.replace(/(^|\s)#.*$/, "").trimEnd())
  .filter((line) => line.trim() !== "");

/** The lines of the top-level block that starts with `key:`. */
function block(key: string): string[] {
  const start = lines.indexOf(`${key}:`);
  if (start === -1) return [];
  const end = lines.findIndex((line, i) => i > start && /^\S/.test(line));
  return lines.slice(start + 1, end === -1 ? undefined : end).map((line) => line.trim());
}

describe("sync-test-branch workflow", () => {
  it("runs after a push to main, or by hand, and only from main", () => {
    expect(block("on")).toEqual(["push:", "branches: [main]", "workflow_dispatch:"]);
    expect(lines).toContain("    if: github.ref == 'refs/heads/main'");
  });

  it("moves only the test branch, to the merged commit", () => {
    const pushes = lines.filter((line) => /\bgit\s+push\b/.test(line));
    expect(pushes.map((line) => line.trim())).toEqual([
      'run: git push --force origin "$GITHUB_SHA:refs/heads/test"',
    ]);
  });

  it("asks only for write access to the repository's contents", () => {
    expect(block("permissions")).toEqual(["contents: write"]);
  });

  it("runs one at a time, never cancelling a run halfway", () => {
    expect(block("concurrency")).toEqual(["group: sync-test-branch", "cancel-in-progress: false"]);
  });

  it("runs no project code and uses no secret but the deploy hook", () => {
    const code = lines.join("\n");
    expect(code).not.toMatch(/\bnpm\b|\bnpx\b|\bnode\b/);
    expect([...code.matchAll(/secrets\.(\w+)/g)].map((match) => match[1])).toEqual([
      "VERCEL_TEST_DEPLOY_HOOK",
    ]);
  });

  it("asks Vercel to build test through the deploy hook, after moving the branch", () => {
    const push = lines.findIndex((line) => /\bgit\s+push\b/.test(line));
    const hook = lines.findIndex((line) => /curl .*-X POST "\$VERCEL_TEST_DEPLOY_HOOK"/.test(line));
    expect(push).toBeGreaterThan(-1);
    expect(hook).toBeGreaterThan(push);
    expect(lines[hook]).toContain("--fail");
  });

  it("never prints the deploy hook address", () => {
    const prints = lines.filter((line) => /\b(echo|printf)\b/.test(line));
    for (const line of prints) expect(line).not.toContain("$VERCEL_TEST_DEPLOY_HOOK");
  });

  it("pins every action to a full commit SHA with its version in a comment", () => {
    const uses = workflow.split("\n").filter((line) => /^\s*(-\s+)?uses:/.test(line));
    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) {
      expect(line).toMatch(/uses:\s+[\w.-]+\/[\w.-]+@[0-9a-f]{40} # v\d+(\.\d+)*$/);
    }
  });
});
