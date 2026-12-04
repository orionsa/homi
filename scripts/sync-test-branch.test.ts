/**
 * The "Sync test branch" workflow (decision #41) moves `test` to each merged
 * `main` commit, for the fixed test address. It holds write access to the
 * repository, so these tests keep it narrow: it runs only after a merge, only
 * ever moves `test`, runs no project code and uses no other secret.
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
  it("runs only after a push to main", () => {
    expect(block("on")).toEqual(["push:", "branches: [main]"]);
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

  it("runs no project code and uses no secret", () => {
    const code = lines.join("\n");
    expect(code).not.toMatch(/\bnpm\b|\bnpx\b|\bnode\b/);
    expect(code).not.toMatch(/secrets\./);
  });

  it("pins every action to a full commit SHA with its version in a comment", () => {
    const uses = workflow.split("\n").filter((line) => /^\s*(-\s+)?uses:/.test(line));
    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) {
      expect(line).toMatch(/uses:\s+[\w.-]+\/[\w.-]+@[0-9a-f]{40} # v\d+(\.\d+)*$/);
    }
  });
});
