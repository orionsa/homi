import { describe, expect, it } from "vitest";

import { seededLogins } from "./check-test-logins.ts";

describe("seededLogins", () => {
  it("AC-2.4 checks every seeded login, including the ones without a house", () => {
    expect(seededLogins()).toEqual([
      "admin.a@example.com",
      "adult.a@example.com",
      "admin.b@example.com",
      "nohouse@example.com",
      "notallowed@example.com",
    ]);
  });
});
