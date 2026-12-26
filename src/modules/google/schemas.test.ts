import { describe, expect, it } from "vitest";

import { connectGrantSchema } from "./schemas";

describe("connectGrantSchema", () => {
  it("takes an account address and a token", () => {
    const grant = { email: "someone@example.com", refreshToken: "made-up" };
    expect(connectGrantSchema.parse(grant)).toEqual(grant);
  });

  it("refuses a missing or empty token, an endless one, and an address that isn't one", () => {
    const email = "someone@example.com";
    expect(connectGrantSchema.safeParse({ email }).success).toBe(false);
    expect(connectGrantSchema.safeParse({ email, refreshToken: "" }).success).toBe(false);
    expect(connectGrantSchema.safeParse({ email, refreshToken: "a".repeat(2049) }).success).toBe(
      false,
    );
    expect(
      connectGrantSchema.safeParse({ email: "someone", refreshToken: "made-up" }).success,
    ).toBe(false);
  });
});
