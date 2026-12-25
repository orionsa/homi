import { describe, expect, it } from "vitest";

import { driveGrantSchema } from "./schemas";

describe("driveGrantSchema", () => {
  it("takes an account address and a token", () => {
    const grant = { email: "someone@example.com", refreshToken: "made-up" };
    expect(driveGrantSchema.parse(grant)).toEqual(grant);
  });

  it("refuses a missing or empty token, an endless one, and an address that isn't one", () => {
    const email = "someone@example.com";
    expect(driveGrantSchema.safeParse({ email }).success).toBe(false);
    expect(driveGrantSchema.safeParse({ email, refreshToken: "" }).success).toBe(false);
    expect(driveGrantSchema.safeParse({ email, refreshToken: "a".repeat(2049) }).success).toBe(
      false,
    );
    expect(driveGrantSchema.safeParse({ email: "someone", refreshToken: "made-up" }).success).toBe(
      false,
    );
  });
});
