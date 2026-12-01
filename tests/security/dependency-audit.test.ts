/**
 * Dependency audit (spec 001, AC-7.3).
 *
 * Builds a throwaway project in a temporary folder that depends on a library
 * version with a published high-severity advisory, then runs the exact
 * `check:audit` command from package.json against it. Nothing vulnerable is
 * ever added to this repository. Needs internet access (the npm registry).
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ourScripts = (
  JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8")) as {
    scripts: Record<string, string>;
  }
).scripts;

// lodash 4.17.20 has published high-severity advisories (for example command
// injection in `template`, GHSA-35jh-r3h4-6jhm).
const VULNERABLE = { lodash: "4.17.20" };

function npm(args: string[], cwd: string) {
  const result = spawnSync("npm", args, { cwd, encoding: "utf8" });
  return { exitCode: result.status, output: `${result.stdout}\n${result.stderr}` };
}

describe("dependency audit", () => {
  const folders: string[] = [];
  afterAll(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

  function projectWith(dependencies: Record<string, string>): string {
    const folder = mkdtempSync(path.join(tmpdir(), "homi-audit-"));
    folders.push(folder);
    const packageJson = {
      name: "audit-fixture",
      version: "0.0.0",
      private: true,
      dependencies,
      scripts: { "check:audit": ourScripts["check:audit"] },
    };
    writeFileSync(path.join(folder, "package.json"), JSON.stringify(packageJson, null, 2));
    // Writes only the lockfile: nothing is downloaded or run.
    const lock = npm(["install", "--package-lock-only", "--ignore-scripts", "--no-audit"], folder);
    expect(lock.exitCode, lock.output).toBe(0);
    return folder;
  }

  it("uses npm audit at the high level", () => {
    expect(ourScripts["check:audit"]).toBe("npm audit --audit-level=high");
  });

  it("AC-7.3 audit fails on a high-severity advisory", () => {
    const folder = projectWith(VULNERABLE);
    const { exitCode, output } = npm(["run", "check:audit"], folder);
    expect(exitCode).not.toBe(0);
    expect(output).toContain("lodash");
    expect(output).toMatch(/high/i);
  }, 60_000);

  it("passes on a project with no known advisories", () => {
    const folder = projectWith({});
    const { exitCode, output } = npm(["run", "check:audit"], folder);
    expect(exitCode, output).toBe(0);
  }, 60_000);
});
