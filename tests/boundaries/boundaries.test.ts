/**
 * Module boundary check (spec 001, AC-2.5; constitution II).
 *
 * Runs the real rules in .dependency-cruiser.cjs against a small fake project
 * (fixtures/project) that breaks each rule once on purpose.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const depcruise = path.join(repoRoot, "node_modules", ".bin", "depcruise");
const config = path.join(repoRoot, ".dependency-cruiser.cjs");

type Violation = { from: string; to: string; rule: { name: string } };

function cruise(cwd: string, outputType: "json" | "err") {
  const result = spawnSync(depcruise, ["src", "--config", config, "--output-type", outputType], {
    cwd,
    encoding: "utf8",
  });
  return { exitCode: result.status, stdout: result.stdout, stderr: result.stderr };
}

const fixture = path.join(repoRoot, "tests/boundaries/fixtures/project");
const report = JSON.parse(cruise(fixture, "json").stdout) as {
  summary: { violations: Violation[] };
};
const violations = report.summary.violations.map((v) => `${v.rule.name}: ${v.from} → ${v.to}`);

describe("module boundaries", () => {
  it("AC-2.5 boundary check names the offending file", () => {
    const { exitCode, stdout } = cruise(fixture, "err");
    expect(exitCode).not.toBe(0);
    expect(stdout).toContain("src/app/page.ts");
    expect(violations).toContain(
      "module-internals-from-outside: src/app/page.ts → src/modules/tasks/queries/list-tasks.ts",
    );
  });

  it("fails when a module imports another module's private file", () => {
    expect(violations).toContain(
      "module-internals-from-another-module: src/modules/finance/commands/create-expense.ts → src/modules/tasks/queries/list-tasks.ts",
    );
  });

  it("fails when src/ui imports a module", () => {
    expect(violations).toContain(
      "ui-imports-module: src/ui/task-list.ts → src/modules/tasks/index.ts",
    );
  });

  it("fails on circular imports", () => {
    expect(violations.some((v) => v.startsWith("no-circular: src/lib/"))).toBe(true);
  });

  it("allows imports through index.ts and within a module", () => {
    const fromAllowedFiles = report.summary.violations.filter(
      (v) =>
        v.from === "src/app/clean.ts" ||
        v.from === "src/modules/finance/index.ts" ||
        v.from === "src/modules/tasks/index.ts",
    );
    expect(fromAllowedFiles).toEqual([]);
    expect(violations).toHaveLength(4);
  });

  it("passes on this repository's own code", () => {
    const { exitCode, stdout } = cruise(repoRoot, "err");
    expect(stdout).toContain("no dependency violations found");
    expect(exitCode).toBe(0);
  });
});
