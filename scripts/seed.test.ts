import { describe, expect, it } from "vitest";

import { latestFebruary } from "./seed-budgets.ts";
import { examplePdf, seedDocumentsId } from "./seed-documents.ts";

import {
  SEED_HOUSE_CREATORS,
  SEED_HOUSES,
  SEED_LOGINS_WITHOUT_HOUSE,
  SEED_MEMBERS,
  seedSettings,
} from "./seed.ts";

const complete = {
  HOMI_ENV: "local",
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  SUPABASE_SERVICE_ROLE_KEY: "placeholder-not-a-key",
  DATABASE_URL: "postgresql://placeholder@127.0.0.1:54322/postgres",
  // Built at run time: no password-like value is ever written in the repository.
  TEST_USER_PASSWORD: "x".repeat(16),
};

describe("seed", () => {
  it("FR-035 seed refuses in production", () => {
    expect(() => seedSettings({ ...complete, HOMI_ENV: "production" })).toThrow(
      /refuses to run in production/,
    );
  });

  it("runs locally and in test", () => {
    expect(seedSettings(complete).homiEnv).toBe("local");
    expect(seedSettings({ ...complete, HOMI_ENV: "test" }).homiEnv).toBe("test");
  });

  it("names every missing setting, never a value", () => {
    expect(() => seedSettings({ HOMI_ENV: "local" })).toThrow(
      "The seed needs these settings: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DATABASE_URL, TEST_USER_PASSWORD.",
    );
  });

  it("refuses a short password", () => {
    expect(() => seedSettings({ ...complete, TEST_USER_PASSWORD: "short" })).toThrow(
      /12 characters/,
    );
  });

  it("FR-034 matches the documented seed data", () => {
    expect(SEED_HOUSES.map((house) => house.name)).toEqual(["Test House A", "Test House B"]);
    expect(SEED_MEMBERS.map((m) => [m.house, m.displayName, m.role, m.email])).toEqual([
      ["Test House A", "Admin A", "admin", "admin.a@example.com"],
      ["Test House A", "Adult A", "adult", "adult.a@example.com"],
      ["Test House A", "Kid A", "kid", null],
      ["Test House B", "Admin B", "admin", "admin.b@example.com"],
    ]);
    expect([...SEED_LOGINS_WITHOUT_HOUSE]).toEqual([
      "nohouse@example.com",
      "notallowed@example.com",
    ]);
    // Spec 002: one may create a house, the other may not.
    expect([...SEED_HOUSE_CREATORS]).toEqual(["nohouse@example.com"]);
    // Reserved example.com addresses only: never a real person's.
    for (const member of SEED_MEMBERS) {
      if (member.email) expect(member.email).toMatch(/@example\.com$/);
    }
  });

  it("009 the refunded coat is in the latest February at least 2 months back", () => {
    expect(latestFebruary("2026-12")).toBe("2026-02");
    expect(latestFebruary("2026-04")).toBe("2026-02");
    expect(latestFebruary("2026-03")).toBe("2025-02");
    expect(latestFebruary("2026-02")).toBe("2025-02");
  });

  it("010 the seeded PDF is a whole PDF, made here, and the seed's ids stay the same", () => {
    const text = new TextDecoder().decode(examplePdf("Car insurance"));
    expect(text.startsWith("%PDF-")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    // Where the cross-reference table starts is written at the end, and is right.
    const start = Number(/startxref\n(\d+)\n/.exec(text)![1]);
    expect(text.slice(start, start + 4)).toBe("xref");
    expect(text).toContain("(Car insurance)");
    const house = SEED_HOUSES[0].id;
    expect(seedDocumentsId(house, "car-insurance")).toBe(seedDocumentsId(house, "car-insurance"));
    expect(seedDocumentsId(house, "car-insurance")).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});
