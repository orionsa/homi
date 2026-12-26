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
