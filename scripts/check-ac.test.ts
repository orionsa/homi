import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  coverage,
  manualExceptions,
  report,
  specCriteria,
  specFolders,
  testNames,
} from "./check-ac.ts";

const SPEC = `
1. **AC-91.1** — **Given** a signed-out visitor, **When** …
2. **AC-91.2** — **Given** …
Mentioned again: **AC-91.1**. A plain AC-99.9 isn't a criterion.
3. **AC-92.1** — **Given** …
`;

describe("specCriteria", () => {
  it("lists each bold criterion id once, in order", () => {
    expect(specCriteria(SPEC)).toEqual(["AC-91.1", "AC-91.2", "AC-92.1"]);
  });
});

describe("testNames", () => {
  it("reads unit and end-to-end test names", () => {
    const code = [
      'describe("AC-91.1 signing in", () => {',
      "  it('AC-91.2 shows the house', () => {});",
      "  test(`AC-92.1 runs in CI`, async () => {});",
      '  test.describe("AC-93.1 gallery", () => {});',
      '  it.each([["a", 1], ["b", (2)]])("AC-94.1 case %s", () => {});',
      '  it("a name with \\"quotes\\" and AC-95.1", () => {});',
    ].join("\n");
    expect(testNames("src/x.test.ts", code)).toEqual([
      "AC-91.1 signing in",
      "AC-91.2 shows the house",
      "AC-92.1 runs in CI",
      "AC-93.1 gallery",
      'a name with \\"quotes\\" and AC-95.1',
      "AC-94.1 case %s",
    ]);
  });

  it("ignores skipped tests, comments and code that only mentions an id", () => {
    const code = [
      '  it.skip("AC-91.1 not yet", () => {});',
      '  test.fixme("AC-91.2 later", () => {});',
      '  // it("AC-92.1 commented out", () => {});',
      '  const label = "AC-93.1";',
    ].join("\n");
    expect(testNames("tests/e2e/x.spec.ts", code)).toEqual([]);
  });

  it("reads database test descriptions that start with an id", () => {
    const sql = [
      "-- AC-99.9 in a comment doesn't count",
      "select ok(true, 'AC-95.4 every household table follows the conventions');",
      "select is(x, 'AC-95.2 the app role can''t delete', 'other');",
      "select ok(true, 'not a criterion');",
    ].join("\n");
    expect(testNames("supabase/tests/x.test.sql", sql)).toEqual([
      "AC-95.4 every household table follows the conventions",
      "AC-95.2 the app role can''t delete",
    ]);
  });

  it("reads CI step and job names, not comments", () => {
    const workflow = [
      "# AC-99.9 in a comment doesn't count",
      "jobs:",
      "  migrate-test:",
      "    name: migrate-test",
      "    steps:",
      "      - name: AC-92.3 apply migrations to homi-test",
      "        run: npx supabase db push",
    ].join("\n");
    expect(testNames(".github/workflows/x.yml", workflow)).toEqual([
      "migrate-test",
      "AC-92.3 apply migrations to homi-test",
    ]);
  });

  it("reads nothing from other files", () => {
    expect(testNames("src/lib/x.ts", 'it("AC-91.1 not a test file", () => {});')).toEqual([]);
  });
});

describe("manualExceptions", () => {
  it("reads each declared exception with its reason", () => {
    const tasks = [
      "  - **Covers**: AC-96.1, AC-96.4",
      "  - **Manual-only exception (constitution IV)**: AC-96.4's email can't be automated.",
    ].join("\n");
    expect(manualExceptions(tasks)).toEqual(
      new Map([["AC-96.4", "AC-96.4's email can't be automated."]]),
    );
  });
});

describe("coverage and report", () => {
  const criteria = ["AC-91.1", "AC-91.2", "AC-92.1"];

  it("SC-008 passes when every criterion is tested or a declared exception", () => {
    const result = coverage(
      criteria,
      ["AC-91.1 signs in", "AC-92.1 AC-91.1 both"],
      new Map([["AC-91.2", "needs a real phone"]]),
    );
    expect(result).toEqual({
      tested: ["AC-91.1", "AC-92.1"],
      exceptions: [{ id: "AC-91.2", reason: "needs a real phone", alsoTested: false }],
      uncovered: [],
      unknownExceptions: [],
    });
    const { ok, text } = report("specs/x/spec.md", criteria, result);
    expect(ok).toBe(true);
    expect(text).toContain("3 acceptance criteria, 2 named in automated tests.");
    expect(text).toContain("Manual-only exception AC-91.2: needs a real phone");
  });

  it("SC-008 lists every uncovered criterion and fails", () => {
    const result = coverage(criteria, ["AC-91.1 signs in"], new Map());
    expect(result.uncovered).toEqual(["AC-91.2", "AC-92.1"]);
    const { ok, text } = report("specs/x/spec.md", criteria, result);
    expect(ok).toBe(false);
    expect(text).toContain("Not covered: AC-91.2");
    expect(text).toContain("Not covered: AC-92.1");
  });

  it("SC-008 fails on an exception for a criterion the spec doesn't have", () => {
    const result = coverage(
      criteria,
      ["AC-91.1", "AC-91.2", "AC-92.1"],
      new Map([["AC-97.7", "stale"]]),
    );
    expect(result.unknownExceptions).toEqual(["AC-97.7"]);
    expect(report("specs/x/spec.md", criteria, result).ok).toBe(false);
  });
});

describe("specFolders", () => {
  it("SC-008 checks a spec only once it has a tasks.md", () => {
    const root = mkdtempSync(join(tmpdir(), "check-ac-"));
    try {
      const make = (name: string, files: string[]) => {
        mkdirSync(join(root, name));
        for (const file of files) writeFileSync(join(root, name, file), "");
      };
      make("001-built", ["spec.md", "tasks.md"]);
      make("002-specified", ["spec.md"]);
      make("003-no-spec", ["notes.md"]);
      expect(specFolders(root)).toEqual([
        { folder: join(root, "001-built"), checked: true },
        { folder: join(root, "002-specified"), checked: false },
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
