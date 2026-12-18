import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Spec 003 (AC-9.5, FR-029): while the `finance` switch is off in production,
// every money page and action answers "page not found". How the switch itself
// is read is tested in src/lib/release.test.ts; this checks that every money
// page and action goes through it, so a new one can't forget.

const MONEY = join(process.cwd(), "src/app/(app)/(shell)/money");

function filesUnder(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

// Money's own screens, and "Money basics" in the setup steps (T024).
const files = [
  ...filesUnder(MONEY),
  ...filesUnder(join(process.cwd(), "src/app/(app)/setup/money")),
];
const source = (path: string) => readFileSync(path, "utf8");

describe("the money release switch", () => {
  it("003 AC-9.5 money pages answer page not found when finance is off in production", () => {
    const shared = source(join(MONEY, "money-server.ts"));
    // moneyPage: the switch first, then the member.
    expect(shared).toMatch(
      /export async function moneyPage\(\) \{\s+await requireReleased\("finance"\);/,
    );
    // moneyAction: "page not found" unless released.
    expect(shared).toMatch(/if \(!\(await isReleased\("finance"\)\)\) notFound\(\);/);

    const pages = files.filter((path) => path.endsWith("page.tsx"));
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) {
      const body = source(page).split("export default async function")[1] ?? "";
      // The page's first awaited step is moneyPage().
      const firstAwait = body.slice(body.indexOf("await "));
      expect(firstAwait.startsWith("await moneyPage();"), page).toBe(true);
    }
  });

  it("003 AC-9.5 every money action checks the switch before anything else", () => {
    const actions = files.filter((path) => path.endsWith("actions.ts"));
    expect(actions.length).toBeGreaterThan(0);
    for (const file of actions) {
      const exported = source(file)
        .split(/\nexport async function /)
        .slice(1);
      expect(exported.length, file).toBeGreaterThan(0);
      for (const action of exported) {
        const name = action.slice(0, action.indexOf("("));
        expect(action, `${file} ${name}`).toMatch(/await moneyAction\(/);
      }
    }
  });

  // Spec 009 (AC-8.5): Budgets needs the `dashboard` switch as well.
  it("009 AC-8.5 Budgets' page and actions answer page not found while dashboard is off", () => {
    const budgets = files.filter((path) => path.includes(join("settings", "budgets")));
    const page = budgets.find((path) => path.endsWith("page.tsx"));
    const actions = budgets.find((path) => path.endsWith("actions.ts"));
    expect(page).toBeDefined();
    expect(actions).toBeDefined();
    // The page: moneyPage(), then the dashboard switch, before anything else.
    expect(source(page!)).toMatch(/await moneyPage\(\);\s+await requireReleased\("dashboard"\);/);
    // Each action: moneyAction(), then "page not found" unless dashboard is released.
    const exported = source(actions!)
      .split(/\nexport async function /)
      .slice(1);
    expect(exported.length).toBeGreaterThan(0);
    for (const action of exported) {
      expect(action).toMatch(
        /await moneyAction\(PATH\);\s+if \(!\(await isReleased\("dashboard"\)\)\) notFound\(\);/,
      );
    }
    // Money settings shows the Budgets row only while dashboard is released.
    const settings = source(join(MONEY, "settings", "page.tsx"));
    expect(settings).toMatch(/const budgets = await isReleased\("dashboard"\);/);
    expect(settings).toMatch(
      /\{budgets \? \(\s+<Card as="section">[\s\S]*?\/money\/settings\/budgets/,
    );
  });
});
