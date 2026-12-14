import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Spec 005 (AC-8.4): while the `shopping` or `finance` switch is off in
// production, every shopping page and action answers "page not found". How a
// switch is read is tested in src/lib/release.test.ts; this checks that every
// shopping page and action goes through both, so a new one can't forget.

const SHOPPING = join(process.cwd(), "src/app/(app)/(shell)/shopping");

function filesUnder(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

// The "Shopping" setup step (T019) is gated the same way.
const SETUP_SHOPPING = join(process.cwd(), "src/app/(app)/setup/shopping");

const files = [...filesUnder(SHOPPING), ...filesUnder(SETUP_SHOPPING)];
const source = (path: string) => readFileSync(path, "utf8");

describe("the shopping release switches", () => {
  it("005 AC-8.4 shopping pages and actions answer page not found when shopping or finance is off in production", () => {
    const shared = source(join(SHOPPING, "shopping-server.ts"));
    // shoppingPage: both switches first, then the member.
    expect(shared).toMatch(
      /export async function shoppingPage\(\) \{\s+await requireReleased\("shopping"\);\s+await requireReleased\("finance"\);\s+return requireMember\(\);/,
    );
    // shoppingAction: "page not found" unless both are released.
    expect(shared).toMatch(
      /return \(await isReleased\("shopping"\)\) && \(await isReleased\("finance"\)\);/,
    );
    expect(shared).toMatch(/if \(!\(await shoppingReleased\(\)\)\) notFound\(\);/);

    const pages = files.filter((path) => path.endsWith("page.tsx"));
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) {
      const body = source(page).split("export default async function")[1] ?? "";
      const firstAwait = body.slice(body.indexOf("await "));
      expect(firstAwait.startsWith("await shoppingPage();"), page).toBe(true);
    }

    const actions = files.filter((path) => path.endsWith("actions.ts"));
    expect(actions.length).toBeGreaterThan(0);
    for (const file of actions) {
      const exported = source(file)
        .split(/\nexport async function /)
        .slice(1);
      expect(exported.length, file).toBeGreaterThan(0);
      for (const action of exported) {
        const name = action.slice(0, action.indexOf("("));
        const firstAwait = action.slice(action.indexOf("await "));
        expect(firstAwait.startsWith("await shoppingAction("), `${file} ${name}`).toBe(true);
      }
    }
  });
});

describe("the going-shopping signs on the home screen (T018)", () => {
  it("005 AC-8.4 the home screen loads going-shopping signs and live refresh only while shopping is released", () => {
    const home = source(join(process.cwd(), "src/app/(app)/(shell)/page.tsx"));
    expect(home).toMatch(/const shoppingOn = await shoppingReleased\(\);/);
    // The only database read of shopping, behind the switches.
    expect(home.match(/goingShopping\b/g)?.length).toBe(2); // the import and the call
    expect(home).toMatch(/shoppingOn \? await withUserTransaction\(user, goingShopping\) : \[\]/);
    // The live channel joins only while released.
    expect(home.match(/<LiveRefresh\b/g)?.length).toBe(1);
    expect(home).toMatch(
      /\{shoppingOn \? <LiveRefresh houseId=\{house\.id\} catchUpOnFirstJoin=\{false\} \/> : null\}/,
    );
  });
});

describe("the trip link on a money expense (T013)", () => {
  const MONEY = join(process.cwd(), "src/app/(app)/(shell)/money");

  it("shows only while shopping is released, and money's screens never import shopping", () => {
    const page = source(join(MONEY, "expenses/[id]/page.tsx"));
    // The link is built only when the expense came from shopping and the switch is on.
    expect(page).toMatch(
      /source === "shopping" && expense\.sourceId && \(await isReleased\("shopping"\)\)\s*\?\s*`\/shopping\/trips\/\$\{expense\.sourceId\}`\s*:\s*null/,
    );
    // Money's screens don't depend on shopping: they work with it switched off.
    // (Money's delete-category action does call shopping, to move the lists
    // that use the category: research R6, T014.)
    for (const path of filesUnder(MONEY).filter((file) => file.endsWith(".tsx"))) {
      expect(source(path), path).not.toMatch(/from "@\/modules\/shopping/);
    }
  });
});
