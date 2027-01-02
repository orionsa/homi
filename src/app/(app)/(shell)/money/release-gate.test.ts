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
        // `importAction()` starts with it; the import's own test below checks that.
        expect(action, `${file} ${name}`).toMatch(/await (moneyAction\(|importAction\(\))/);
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

  // Spec 009 (T020; research R11): once `dashboard` was on in production,
  // spec 003's old month summary was removed, so the money month always draws
  // the dashboard. Its links to the dashboard's own pages still follow the
  // switch (the year and "over time" checks below).
  it("009 T020 the money month always draws the dashboard, never the old summary", () => {
    const page = source(join(MONEY, "page.tsx"));
    expect(page).toMatch(/dashboard: await getDashboard\(tx, month, compare\)/);
    expect(page).not.toMatch(/getMonthSummary|monthSummaryParts|SummaryTiles/);
    expect(page).toMatch(/<Trend trend=\{dashboard\.trend\}/);
    expect(page).toMatch(/<Dashboard\s/);
  });

  // Spec 009 (AC-8.5): the dashboard's own pages need the `dashboard` switch
  // as well as `finance`: "page not found" while it's off.
  it("009 AC-8.5 with dashboard off, a category's page is page not found", () => {
    const page = source(join(MONEY, "categories", "[id]", "page.tsx"));
    expect(page).toMatch(/await moneyPage\(\);\s+await requireReleased\("dashboard"\);/);
    // "Over time" beside the list's filter only while the switch is on.
    const month = source(join(MONEY, "page.tsx"));
    expect(month).toMatch(/const withDashboard = await isReleased\("dashboard"\);/);
    expect(month).toMatch(/\{withDashboard \? \(\s+<Button\s+href=\{`\/money\/categories\//);
  });

  it("009 AC-8.5 with dashboard off, a tag's page has only its lists", () => {
    const page = source(join(MONEY, "tags", "[id]", "page.tsx"));
    expect(page).toMatch(/const withCharts = await isReleased\("dashboard"\);/);
    // The charts, and the pie's filter, only while released.
    expect(page).toMatch(/\{withCharts \? <TagCharts /);
    expect(page).toMatch(/const chosen =\s+withCharts &&/);
  });

  it("009 AC-8.5 with dashboard off, the year view is page not found", () => {
    const page = source(join(MONEY, "year", "page.tsx"));
    expect(page).toMatch(/await moneyPage\(\);\s+await requireReleased\("dashboard"\);/);
    // The Year link only while the switch is on.
    const month = source(join(MONEY, "page.tsx"));
    expect(month).toMatch(
      /\{withDashboard \? \(\s+<div[^>]*>\s+<Button href=\{`\/money\/year\?year=/,
    );
  });

  it("009 AC-8.5 with dashboard off, Today has no budget section even with finance on", () => {
    const today = source(join(process.cwd(), "src/app/(app)/(shell)/page.tsx"));
    expect(today).toMatch(/const budgetOn = financeOn && \(await isReleased\("dashboard"\)\);/);
    expect(today).toMatch(/budgetOn\s+\? await withUserTransaction/);
    expect(today).toMatch(/\{budget \? \(?\s*<TodayBudget/);
  });

  // Spec 011 (AC-6.7): the export needs the `export` switch as well.
  it("011 AC-6.7 with export off there is no settings row, and the export page is page not found", () => {
    const page = source(join(MONEY, "export", "page.tsx"));
    expect(page).toMatch(/await moneyPage\(\);\s+await requireReleased\("export"\);/);
    const exported = source(join(MONEY, "export", "actions.ts"))
      .split(/\nexport async function /)
      .slice(1);
    expect(exported.length).toBeGreaterThan(0);
    for (const action of exported) {
      expect(action).toMatch(
        /await moneyAction\(PATH\);\s+if \(!\(await isReleased\("export"\)\)\) notFound\(\);/,
      );
    }
    const settings = source(join(MONEY, "settings", "page.tsx"));
    expect(settings).toMatch(/const exporting = await isReleased\("export"\);/);
    expect(settings).toMatch(/\{exporting \? \(\s+<Card as="section">[\s\S]*?\/money\/export/);
  });

  it("011 AC-6.7 with export off there is no Google Sheets export setting", () => {
    // The type belongs to the `export` switch (catalog.test.ts), and the screen
    // lists only the types whose switch is on.
    const page = source(
      join(process.cwd(), "src/app/(app)/(shell)/profile/notifications/page.tsx"),
    );
    expect(page).toMatch(
      /const feature = typeFeature\(type\);\s+if \(feature === null \|\| \(await isReleased\(feature\)\)\) types\.push\(type\);/,
    );
    expect(page).toMatch(/<TypesForm types=\{types\}/);
  });

  // Spec 011 (AC-6.7): the offer before deleting a house needs both switches.
  it("011 AC-6.7 with export or finance off, the delete-house screen offers no export", () => {
    const page = source(join(process.cwd(), "src/app/(app)/(shell)/settings/house/page.tsx"));
    expect(page).toMatch(/\{\(await offersExport\(user\)\) \? \([\s\S]*?\/money\/export/);
    expect(page.match(/\/money\/export/g)).toHaveLength(1);
    expect(page).toMatch(
      /if \(!\(await isReleased\("finance"\)\) \|\| !\(await isReleased\("export"\)\)\) return false;/,
    );
  });

  // Spec 015 (FR-012): the import needs the `import` switch as well.
  it("015 with import off there is no settings row, and its pages are page not found", () => {
    for (const path of [["page.tsx"], ["new", "page.tsx"]]) {
      const page = source(join(MONEY, "import", ...path));
      expect(page).toMatch(/await moneyPage\(\);\s+await requireReleased\("import"\);/);
    }
    const exported = source(join(MONEY, "import", "actions.ts"))
      .split(/\nexport async function /)
      .slice(1);
    expect(exported.length).toBeGreaterThan(0);
    for (const action of exported) {
      // Before anything else in the action's body.
      expect(action.slice(action.indexOf("> {\n") + 3).trimStart()).toMatch(
        /^(const \{[\w, ]+\} = )?await importAction\(\);/,
      );
    }
    expect(source(join(MONEY, "import", "import-server.ts"))).toMatch(
      /function importAction\(\) \{\s+const user = await moneyAction\(IMPORT_PATH\);\s+if \(!\(await isReleased\("import"\)\)\) notFound\(\);/,
    );
    const settings = source(join(MONEY, "settings", "page.tsx"));
    expect(settings).toMatch(/const importing = await isReleased\("import"\);/);
    expect(settings).toMatch(/\{importing \? \(\s+<Card as="section">[\s\S]*?\/money\/import/);
  });
});
