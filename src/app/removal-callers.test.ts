import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Spec 003 (AC-4.7; research R9): every place in the app that removes a
// member or lets one leave also ends their recurring income first, in the
// same transaction. identity can't call finance itself (finance already
// uses identity), so this check makes sure no caller forgets.

const APP = join(process.cwd(), "src/app");

function filesUnder(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

describe("removing a member", () => {
  it("003 AC-4.7 every caller of removeMember and leaveHouse ends the member's income first", () => {
    const callers = filesUnder(APP)
      .filter((path) => /\.(ts|tsx)$/.test(path) && !path.endsWith(".test.ts"))
      .map((path) => ({ path, source: readFileSync(path, "utf8") }))
      .filter(({ source }) => /\b(removeMember|leaveHouse)\(/.test(source));
    expect(callers.length).toBeGreaterThanOrEqual(2);
    for (const { path, source } of callers) {
      const call = source.search(/\b(removeMember|leaveHouse)\(/);
      const ending = source.indexOf("endIncomeOf(");
      expect(ending, path).toBeGreaterThan(-1);
      expect(ending, path).toBeLessThan(call);
    }
  });
});
