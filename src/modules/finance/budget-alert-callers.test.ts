import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Spec 009 (research R3; contracts/finance-module.md, "Changed commands"):
// every finance command that writes what an expense, refund, bill payment or
// budget adds up to ends with checkBudgetAlerts, so no change can cross a
// threshold without the alert. Like spec 007's removal-callers check, this
// reads the source: a command added later that writes those rows and
// forgets the call fails here.

const COMMANDS = join(process.cwd(), "src/modules/finance/commands");

/** Writes month rows, refunds or budgets. */
const WRITES =
  /\.(insertInto|updateTable)\("finance\.(expenses|refunds|budgets)"\)|\bwriteExpenseMonths\(|\brecount\(|\bwriteThisMonth\(/;
/** deleteCategory moves rows with one loop over table names, finance.expenses among them. */
const MOVES_ROWS = /\.updateTable\(table\)/;

/** Commands that write those rows but can't raise spending against a budget. */
const NOT_CHECKED: Record<string, string> = {
  // Ends a budget: with no budget there's nothing to alert about.
  removeBudget: "no budget from this month on",
  // Spec 015, FR-007: only a month that's over, and alerts are about this month.
  importMoney: "only past months",
};

/** Each exported command's name and its body, up to the closing brace at the start of a line. */
function exportedCommands(): { file: string; name: string; body: string }[] {
  return readdirSync(COMMANDS)
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
    .flatMap((file) => {
      const source = readFileSync(join(COMMANDS, file), "utf8");
      return [...source.matchAll(/^export async function (\w+)\(/gm)].map((match) => {
        const start = match.index;
        const end = source.indexOf("\n}\n", start);
        return { file, name: match[1]!, body: source.slice(start, end === -1 ? undefined : end) };
      });
    });
}

describe("budget alerts are checked after every money change (research R3)", () => {
  const writers = exportedCommands().filter(
    ({ body }) =>
      WRITES.test(body) || (MOVES_ROWS.test(body) && body.includes('"finance.expenses"')),
  );

  it("finds the commands the contract lists", () => {
    expect(writers.map(({ name }) => name).sort()).toEqual(
      [
        "addRefund",
        "confirmBillPeriod",
        "createExpense",
        "createShoppingExpenses",
        "deleteCategory",
        "deleteExpense",
        "deleteRefund",
        "importMoney",
        "removeBudget",
        "restoreExpense",
        "restoreRefund",
        "setBudget",
        "undoImport",
        "updateExpense",
        "updateRefund",
      ].sort(),
    );
  });

  it("each command that writes month rows, refunds or budgets calls checkBudgetAlerts", () => {
    const refunds = readFileSync(join(COMMANDS, "refunds.ts"), "utf8");
    // Refunds call it through their shared recount.
    expect(refunds.slice(refunds.indexOf("async function recount("))).toMatch(
      /^async function recount\([\s\S]*?checkBudgetAlerts\([\s\S]*?\n}\n/,
    );
    for (const { file, name, body } of writers) {
      if (name in NOT_CHECKED) continue;
      const calls = /\bcheckBudgetAlerts\(/.test(body) || /\brecount\(/.test(body);
      expect(calls, `${file}: ${name}`).toBe(true);
    }
  });
});
