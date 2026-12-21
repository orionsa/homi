import { describe, expect, it } from "vitest";

import { seedDocumentsId } from "./seed-documents.ts";
import { SEED_HOUSES } from "./seed.ts";

import {
  formatTable,
  measureSettings,
  nineOfTen,
  requestHeaders,
  SCREENS,
  summarise,
  yearBack,
} from "./measure-speed.ts";

// Spec 006, T001. AC-3.3 and AC-3.4 are manual-only exceptions (tasks.md):
// these are the closest automated checks, on the script's own logic.

const password = "p".repeat(24);
const bypass = "b".repeat(32);

describe("006 AC-3.3 measuring: the 9-of-10 time and the slowest", () => {
  it("takes the time 9 of 10 tries beat or match", () => {
    const times = [100, 900, 200, 800, 300, 700, 400, 600, 500, 1500];
    expect(nineOfTen(times)).toBe(900);
  });

  it("works on fewer or more than ten tries (nearest rank)", () => {
    expect(nineOfTen([300])).toBe(300);
    expect(nineOfTen([1, 2, 3, 4, 5])).toBe(5);
    expect(nineOfTen(Array.from({ length: 20 }, (_, i) => i + 1))).toBe(18);
  });

  it("refuses an empty list", () => {
    expect(() => nineOfTen([])).toThrow();
  });

  it("meets the target only under 1 s for 9 of 10 and nothing over 2 s", () => {
    const fast = [...Array<number>(9).fill(400), 1900];
    expect(summarise({ step: "Open Today", times: fast })).toEqual({
      step: "Open Today",
      nineOfTen: 400,
      slowest: 1900,
      meetsTarget: true,
    });
    const oneTooSlow = [...Array<number>(9).fill(400), 2100];
    expect(summarise({ step: "x", times: oneTooSlow }).meetsTarget).toBe(false);
    const twoOverASecond = [...Array<number>(8).fill(400), 1200, 1200];
    expect(summarise({ step: "x", times: twoOverASecond }).meetsTarget).toBe(false);
  });
});

describe("006 AC-3.3 measuring: what the script refuses", () => {
  const good = {
    MEASURE_BASE_URL: "https://homi-git-test-example.vercel.app/",
    MEASURE_USER_PASSWORD: password,
  };

  it("refuses production", () => {
    expect(measureSettings({ ...good, HOMI_ENV: "production" })).toMatch(/Refusing/);
  });

  it("refuses running without a password", () => {
    expect(measureSettings({ MEASURE_BASE_URL: good.MEASURE_BASE_URL })).toMatch(/password/);
  });

  it("refuses a missing or broken address, and plain http away from this computer", () => {
    expect(measureSettings({ MEASURE_USER_PASSWORD: password })).toMatch(
      /MEASURE_BASE_URL is missing/,
    );
    expect(measureSettings({ ...good, MEASURE_BASE_URL: "not an address" })).toMatch(
      /isn't an address/,
    );
    expect(measureSettings({ ...good, MEASURE_BASE_URL: "http://example.com" })).toMatch(/https/);
  });

  it("uses the address's origin, the measuring password before the local one, and the bypass", () => {
    expect(
      measureSettings({
        ...good,
        TEST_USER_PASSWORD: "local-one",
        VERCEL_AUTOMATION_BYPASS_SECRET: bypass,
      }),
    ).toEqual({
      baseUrl: "https://homi-git-test-example.vercel.app",
      password,
      bypass,
    });
    expect(
      measureSettings({ MEASURE_BASE_URL: "http://localhost:3005", TEST_USER_PASSWORD: password }),
    ).toEqual({
      baseUrl: "http://localhost:3005",
      password,
      bypass: undefined,
    });
  });

  it("sends the bypass only as Vercel's header, and nothing without one", () => {
    expect(requestHeaders({ baseUrl: "https://x", password, bypass })).toEqual({
      "x-vercel-protection-bypass": bypass,
      "x-vercel-set-bypass-cookie": "true",
    });
    expect(requestHeaders({ baseUrl: "https://x", password })).toEqual({});
  });
});

describe("006 AC-3.4 measuring: the table for the pull request", () => {
  const results = [
    { step: "Open Today", times: [...Array<number>(9).fill(350), 800] },
    { step: "Save profile name", times: [...Array<number>(8).fill(600), 1300, 2500] },
  ];

  it("shows each step's 9-of-10 time, slowest and whether it meets the target", () => {
    const table = formatTable(results, "Measured now.");
    expect(table).toContain("| Open Today | 0.35 s | 0.80 s | yes |");
    expect(table).toContain("| Save profile name | 1.30 s | 2.50 s | no |");
    expect(table).toContain("Targets: 9 of 10 under 1.00 s, none over 2.00 s.");
  });

  it("never contains a setting's value", () => {
    const table = formatTable(results, "Measured now.");
    for (const secret of [password, bypass, "homi-git-test"]) expect(table).not.toContain(secret);
  });
});

describe("009 SC-002 measuring the money dashboard", () => {
  it("lists the dashboard on a month a year back among the measured screens", () => {
    const dashboard = SCREENS.find((screen) => screen.path.startsWith("/money?month="));
    expect(dashboard?.path).toBe(`/money?month=${yearBack(new Date())}`);
    expect(yearBack(new Date("2027-03-15T10:00:00Z"))).toBe("2026-03");
    expect(yearBack(new Date("2027-12-31T10:00:00Z"))).toBe("2026-12");
  });
});

describe("010 SC-004 measuring documents", () => {
  it("lists Documents and a seeded document among the measured screens", () => {
    expect(SCREENS.map((screen) => screen.path)).toContain("/documents");
    expect(SCREENS.find((screen) => screen.step === "Open a document")?.path).toBe(
      `/documents/${seedDocumentsId(SEED_HOUSES[0].id, "car-insurance")}`,
    );
  });
});
