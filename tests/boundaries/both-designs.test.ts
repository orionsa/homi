import { describe, expect, it } from "vitest";

import config from "../../playwright.config";
import { CURRENT_DESIGN, DESIGN_COOKIE } from "../../src/lib/design-cookie";

// Spec 012, T014 (AC-6.4; research R3): until today's design is removed (T015),
// the browser tests of specs 001–011 run in both designs. This checks that
// playwright.config.ts still splits its projects between the two.

type Project = NonNullable<typeof config.projects>[number];
const projects = config.projects ?? [];

const inTodaysDesign = ({ use }: Project) => {
  const state = use?.storageState;
  return (
    typeof state === "object" &&
    state.cookies.some(({ name, value }) => name === DESIGN_COOKIE && value === CURRENT_DESIGN)
  );
};
const names = (start: string, today: boolean) =>
  projects
    .filter((project) => project.name?.startsWith(start) && inTodaysDesign(project) === today)
    .map(({ name }) => name!);

describe("the browser tests' projects", () => {
  it("012 AC-6.4 the tests of specs 001–011 run in both designs", () => {
    for (const today of [true, false]) {
      // Each design on both phones, in both languages, and on a computer.
      const phones = names("phone-", today);
      expect(phones.filter((name) => name.includes("ios"))).toHaveLength(1);
      expect(phones.filter((name) => name.includes("android"))).toHaveLength(1);
      expect(phones.filter((name) => name.endsWith("-he"))).toHaveLength(1);
      expect(phones.filter((name) => name.endsWith("-en"))).toHaveLength(1);
      expect(names("desktop-", today)).toHaveLength(1);
    }
    // A phone project leaves out only the production copy's tests.
    for (const { name, testIgnore, testMatch } of projects) {
      if (!name?.startsWith("phone-")) continue;
      expect(testMatch).toBeUndefined();
      const ignored = testIgnore as RegExp;
      expect(ignored.test("/tests/e2e/tasks.spec.ts")).toBe(false);
      expect(ignored.test("/tests/e2e/look/today.spec.ts")).toBe(false);
      expect(ignored.test("/tests/e2e/production/tasks.spec.ts")).toBe(true);
      expect(ignored.test("/tests/e2e/production-look/switch.spec.ts")).toBe(true);
    }
  });

  it("012 AC-6.2 the look switch is turned on only once the other production tests are done", () => {
    const look = projects.find(({ name }) => name === "production-look");
    expect(look?.dependencies).toEqual(["production-mode"]);
    const others = projects.find(({ name }) => name === "production-mode")?.testMatch as RegExp;
    expect(others.test("/tests/e2e/production-look/switch.spec.ts")).toBe(false);
  });
});
