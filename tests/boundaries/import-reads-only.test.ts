/**
 * The import never writes to a spreadsheet the adult chose (spec 015, AC-7.5,
 * research R12). Google's permission would allow it, so this keeps the import's
 * code away from everything that can: it may use only the few things listed
 * here from the google module, and may not call any address itself. What the
 * listed `sheetReader` can send is tested in
 * src/modules/google/client/sheet-reader.test.ts.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const FOLDERS = ["src/app/(app)/(shell)/money/import", "src/lib/sheet-import"];

/** None of these can change anything at Google. Think twice before adding one. */
const ALLOWED = new Set([
  "GoogleCallError",
  "googleSettings",
  "openVisit",
  "sheetReader",
  "SheetReader",
  "TabTooBigError",
]);

/** What a file does that the import may not. */
function problemsIn(code: string): string[] {
  const problems: string[] = [];
  const imports = code.matchAll(/\b(?:import|export)\b([^;]*?)from\s+["']([^"']+)["']/g);
  for (const [, what, from] of imports) {
    if (!/modules\/google/.test(from!)) continue;
    const names = /^\s*(?:type\s+)?\{([^}]*)\}\s*$/.exec(what!)?.[1];
    if (from !== "@/modules/google" || names === undefined) {
      problems.push(`${what!.trim()} from ${from}`);
      continue;
    }
    for (const name of names.split(",")) {
      const original = name
        .trim()
        .replace(/^type\s+/, "")
        .split(/\s+as\s+/)[0]!;
      if (original && !ALLOWED.has(original)) problems.push(original);
    }
  }
  if (/import\(\s*["'][^"']*modules\/google/.test(code)) problems.push("import()");
  if (/\bfetch\s*\(/.test(code)) problems.push("fetch");
  return problems;
}

const files = FOLDERS.filter((folder) => existsSync(folder)).flatMap((folder) =>
  readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
    .map((name) => `${folder}/${name}`),
);

describe("the import only reads", () => {
  it("015 AC-7.5 the import can't reach the client that writes", () => {
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) expect(problemsIn(readFileSync(file, "utf8")), file).toEqual([]);
  });

  it("catches each way around it", () => {
    const allowed =
      'import { googleSettings, sheetReader, type SheetReader } from "@/modules/google";';
    expect(problemsIn(allowed)).toEqual([]);
    for (const wrong of [
      'import { httpGoogleClient } from "@/modules/google";',
      'import {\n  googleSettings,\n  runExport as look,\n} from "@/modules/google";',
      'import * as google from "@/modules/google";',
      'import { httpGoogleClient } from "@/modules/google/client/http";',
      'export { httpGoogleClient } from "@/modules/google";',
      'const google = await import("@/modules/google");',
      'await fetch("https://sheets.googleapis.com", { method: "POST" });',
    ]) {
      expect(problemsIn(wrong), wrong).not.toEqual([]);
    }
  });
});
