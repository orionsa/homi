import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Spec 007 (AC-10.4, FR-020): while the `tasks` switch is off in production,
// every tasks and events page and action answers "page not found". How a
// switch is read is tested in src/lib/release.test.ts; this checks that every
// tasks and events page and action goes through it, so a new one can't forget.

const TASKS = join(process.cwd(), "src/app/(app)/(shell)/tasks");
const EVENTS = join(process.cwd(), "src/app/(app)/(shell)/events");

function filesUnder(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

// Events are part of the tasks feature (spec 007, T012): the same switch.
const files = [...filesUnder(TASKS), ...filesUnder(EVENTS)];
const source = (path: string) => readFileSync(path, "utf8");

describe("the tasks release switch", () => {
  it("007 AC-10.4 tasks pages and actions answer page not found when tasks is off in production", () => {
    const shared = source(join(TASKS, "tasks-server.ts"));
    expect(shared).toMatch(
      /export async function tasksPage\(\) \{\s+await requireReleased\("tasks"\);\s+return requireMember\(\);/,
    );
    expect(shared).toMatch(/if \(!\(await isReleased\("tasks"\)\)\) notFound\(\);/);

    const pages = files.filter((path) => path.endsWith("page.tsx"));
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) {
      const body = source(page).split("export default async function")[1] ?? "";
      const firstAwait = body.slice(body.indexOf("await "));
      expect(firstAwait.startsWith("await tasksPage();"), page).toBe(true);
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
          body.slice(body.indexOf("await ")).startsWith("await tasksAction(") ||
          /^\{\s+return change\(/.test(body);
        expect(gated, `${file} ${name}`).toBe(true);
      }
    }
  });

  it("007 AC-8.5 with finance off, marking done doesn't ask and the task shows no expenses", () => {
    const page = source(join(TASKS, "[id]/page.tsx"));
    // The task page reads the finance switch once, and everything money-related follows it.
    expect(page).toMatch(/const finance = await isReleased\("finance"\);/);
    expect(page).toMatch(/expenses: finance \? await listExpensesBySource\(/);
    // Spec 010 (AC-5.2): and never for a renewal whose document has a live bill.
    expect(page).toMatch(/askCost=\{finance && !renewal\?\.isLinkedToBill\}/);
    // The question is only ever rendered when asked for.
    const buttons = source(join(TASKS, "TaskButtons.tsx"));
    expect(buttons).toMatch(/askCost = false/);
    expect(buttons).toMatch(/\{askCost \? <CostDialog /);
    expect(buttons).toMatch(/askCost\s*\?\s*\(\) => setCostOpen\(true\)\s*:\s*undefined/);
    expect(buttons).toMatch(/setCostAfterRenewal\(askCost\)/);
  });

  it("010 AC-8.6 with documents off, a renewal task's page doesn't ask Renewed until?", () => {
    const page = source(join(TASKS, "[id]/page.tsx"));
    expect(page).toMatch(/const documents = await isReleased\("documents"\);/);
    expect(page).toMatch(
      /renewal: documents && task\.renewalDocumentId \? await getRenewalForTask\(/,
    );
    const buttons = source(join(TASKS, "TaskButtons.tsx"));
    expect(buttons).toMatch(/\{renewalDocumentId \? \(\s*<RenewedDialog/);
  });
});
