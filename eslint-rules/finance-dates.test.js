import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

import { FINANCE_DATE_METHODS } from "../eslint.config.mjs";

// Spec 003, research R4: the finance module may not read a date's parts from a
// Date object. Checked against the real lint configuration, with files that
// only exist in this test (the finance module has no code yet).

const eslint = new ESLint({ cwd: process.cwd() });

/** The rule ids lint reports for `code` at `filePath`. */
async function ruleIdsFor(code, filePath) {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((message) => message.ruleId);
}

describe("R4 risky date methods in the finance module", () => {
  it("refuses every one of them in the finance module", async () => {
    for (const method of FINANCE_DATE_METHODS) {
      const code = `export const part = new Date().${method}();\n`;
      expect(await ruleIdsFor(code, "src/modules/finance/example.ts"), method).toContain(
        "no-restricted-properties",
      );
    }
  }, 30_000);

  it("allows the calendar helpers in the finance module", async () => {
    const code =
      'import { monthOf, todayIn } from "@/lib/months";\n\nexport const month = monthOf(todayIn("Asia/Jerusalem"));\n';
    expect(await ruleIdsFor(code, "src/modules/finance/example.ts")).toEqual([]);
  });

  it("leaves other code alone", async () => {
    const code = "export const year = new Date().getFullYear();\n";
    expect(await ruleIdsFor(code, "src/lib/example.ts")).not.toContain("no-restricted-properties");
  });
});
