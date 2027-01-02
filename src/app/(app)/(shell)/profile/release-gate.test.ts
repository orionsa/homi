import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Spec 013 (AC-6.8): `calendar` alone hides Google Calendar. On the
// production-mode build `tasks` is off too, so tests/e2e/production can't tell
// which of the two did it; this checks the code asks for both.
const source = (path: string) =>
  readFileSync(join(process.cwd(), "src/app/(app)/(shell)/profile", path), "utf8");

describe("the calendar release switch", () => {
  it("013 AC-6.8 the Google Calendar page is page not found while calendar or tasks is off", () => {
    const page = source("google-calendar/page.tsx").split("export default async function")[1]!;
    // tasksPage asks for the `tasks` switch, then the member.
    expect(page).toMatch(/await tasksPage\(\);\s+await requireReleased\("calendar"\);/);
    expect(page.indexOf("await ")).toBe(page.indexOf("await tasksPage()"));
  });

  it("013 AC-6.8 Profile has the Google Calendar card only for an adult, with both switches on", () => {
    const page = source("page.tsx");
    expect(page).toMatch(
      /const calendarOn =\s+member\.role !== "kid" && \(await isReleased\("tasks"\)\) && \(await isReleased\("calendar"\)\);/,
    );
    expect(page).toMatch(/\{calendarOn \? \(\s+<Card[\s\S]*?\/profile\/google-calendar/);
  });
});

// Spec 016 (FR-016): every way into the assistant asks for its own switch.
describe("the assistant release switch", () => {
  it("016 FR-016 both screens and every action ask for it first", () => {
    const shared = source("../assistant-server.ts");
    expect(shared).toMatch(/assistantPage\(\) \{\s+await requireReleased\("assistant"\);/);
    expect(shared).toMatch(
      /assistantAction\([^)]*\)[^{]*\{\s+if \(!\(await isReleased\("assistant"\)\)\) notFound\(\);/,
    );
    for (const folder of ["telegram", "../settings/house/assistant"]) {
      const page = source(`${folder}/page.tsx`).split("export default async function")[1]!;
      expect(page.indexOf("await "), folder).toBe(page.indexOf("await assistantPage()"));
      const actions = source(`${folder}/actions.ts`).split("export async function").slice(1);
      expect(actions.length).toBeGreaterThan(0);
      for (const action of actions) expect(action).toContain("await assistantAction(");
    }
  });

  it("016 FR-016 Profile and House settings have its card only with the switch on", () => {
    const profile = source("page.tsx");
    expect(profile).toMatch(
      /const assistantOn = member\.role !== "kid" && \(await isReleased\("assistant"\)\);/,
    );
    expect(profile).toMatch(/\{assistantOn \? \(\s+<Card[\s\S]*?\/profile\/telegram/);
    expect(source("../settings/house/page.tsx")).toMatch(
      /\{\(await isReleased\("assistant"\)\) \? \(\s+<Card[\s\S]*?\/settings\/house\/assistant/,
    );
  });
});
