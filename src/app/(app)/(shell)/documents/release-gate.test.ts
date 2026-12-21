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
      // Every exported action; `change` is the shared step every small one goes through.
      const exported = text.split(/\nexport async function /).slice(1);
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

  it("010 AC-8.6 with documents off a bill shows no documents", () => {
    // Production-mode browser tests can't open a bill while `finance` is off
    // there, so this checks the page: it reads the documents switches once,
    // and lists documents only when they're on.
    const bill = source(join(process.cwd(), "src/app/(app)/(shell)/money/bills/[id]/page.tsx"));
    expect(bill).toMatch(/const withDocuments = await documentsReleased\(\);/);
    expect(bill).toMatch(/documents: withDocuments \? await listForBill\(tx, bill\.id\) : \[\]/);
    expect(bill.match(/listForBill\(/g)).toHaveLength(1);
  });

  it("010 AC-8.6 with finance off a document has no bill picker and shows no bill", () => {
    const formData = source(join(DOCUMENTS, "form-data.ts"));
    expect(formData).toMatch(/if \(!\(await isReleased\("finance"\)\)\) return null;/);
    const form = source(join(DOCUMENTS, "DocumentForm.tsx"));
    expect(form).toMatch(/\{bills \? \(\s+<Select/);
    const page = source(join(DOCUMENTS, "[id]/page.tsx"));
    expect(page).toMatch(/if \(document\.bill && \(await isReleased\("finance"\)\)\)/);
  });

  it("010 AC-8.6 with documents off Today has no Renewals", () => {
    // Production-mode browser tests also have `tasks` off, so Today shows no
    // sections at all there: this checks the page reads both switches and asks
    // for renewals only when both are on.
    const today = source(join(process.cwd(), "src/app/(app)/(shell)/page.tsx"));
    expect(today).toMatch(/const documentsOn = tasksOn && \(await isReleased\("documents"\)\);/);
    expect(today).toMatch(/renewals: documentsOn \? await listUpcomingRenewals\(tx\)/);
    expect(today.match(/listUpcomingRenewals\(/g)).toHaveLength(1);
    expect(today).toMatch(/\{documentRow && read\.renewals\.length > 0 \? \(\s+<TodayRenewals/);
  });
});
