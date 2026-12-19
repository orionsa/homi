import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Spec 010 (AC-8.6, research R11): while `documents` or `tasks` is off in
// production, every documents page and action answers "page not found". How a
// switch is read is tested in src/lib/release.test.ts; this checks that every
// documents page and action goes through both, so a new one can't forget.

const DOCUMENTS = join(process.cwd(), "src/app/(app)/(shell)/documents");

function filesUnder(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

const files = filesUnder(DOCUMENTS);
const source = (path: string) => readFileSync(path, "utf8");

describe("the documents release switch", () => {
  it("010 AC-8.6 documents pages and actions answer page not found while documents or tasks is off", () => {
    const shared = source(join(DOCUMENTS, "documents-server.ts"));
    expect(shared).toMatch(
      /export async function documentsPage\(\) \{\s+await requireReleased\("documents"\);\s+await requireReleased\("tasks"\);\s+return requireMember\(\);/,
    );
    expect(shared).toMatch(
      /return \(await isReleased\("documents"\)\) && \(await isReleased\("tasks"\)\);/,
    );
    expect(shared).toMatch(/if \(!\(await documentsReleased\(\)\)\) notFound\(\);/);

    const pages = files.filter((path) => path.endsWith("page.tsx"));
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) {
      const body = source(page).split("export default async function")[1] ?? "";
      const firstAwait = body.slice(body.indexOf("await "));
      expect(firstAwait.startsWith("await documentsPage();"), page).toBe(true);
    }

    const actions = files.filter((path) => path.endsWith("actions.ts"));
    expect(actions.length).toBeGreaterThan(0);
    for (const file of actions) {
      const text = source(file);
      // `change` is the shared step every small action goes through.
      const exported = text.split(/\n(?:export )?async function /).slice(1);
      expect(exported.length, file).toBeGreaterThan(0);
      for (const action of exported) {
        const name = action.slice(0, action.indexOf("("));
        const body = action.slice(action.indexOf("{"));
        const gated =
          body.slice(body.indexOf("await ")).startsWith("await documentsAction(") ||
          /^\{\s+return change\(/.test(body);
        expect(gated, `${file} ${name}`).toBe(true);
      }
    }
  });
});
