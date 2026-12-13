import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Spec 005 (edge cases; research R6): when money deletes a category, the
// shopping lists that use it follow, in the same transaction. The finance
// module doesn't know about shopping, so each place in the app that calls
// `deleteCategory` must also call `moveListsToCategory` right after it. This
// finds every caller, so a new one can't forget.

const APP = join(process.cwd(), "src");

function filesUnder(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

describe("lists follow a deleted category", () => {
  it("every caller of deleteCategory moves the shopping lists in the same transaction", () => {
    const callers = filesUnder(APP)
      .filter((path) => /\.tsx?$/.test(path) && !path.endsWith(".test.ts"))
      .filter((path) => !path.includes(join("src", "modules", "finance")))
      .filter((path) => /\bdeleteCategory\(tx\b/.test(readFileSync(path, "utf8")));
    expect(callers.length).toBeGreaterThan(0);
    for (const path of callers) {
      const source = readFileSync(path, "utf8");
      expect(source, path).toMatch(
        /await deleteCategory\(tx, (\w+), ([^;]+)\);\s+await moveListsToCategory\(tx, \1, /,
      );
    }
  });
});
