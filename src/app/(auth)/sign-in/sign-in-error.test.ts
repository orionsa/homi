import { describe, expect, it } from "vitest";

import en from "../../../../messages/en.json";
import he from "../../../../messages/he.json";

import { signInError } from "./sign-in-error";

describe("signInError", () => {
  it("AC-7.8 repeated failed sign-ins are rate limited: Supabase's refusal shows the translated message", () => {
    expect(signInError({ status: 429 })).toBe("tooMany");
    expect(en.signIn.tooMany).toBe("Too many attempts. Please wait a few minutes and try again.");
    expect(he.signIn.tooMany).toBe("יותר מדי ניסיונות. כדאי לחכות כמה דקות ולנסות שוב.");
  });

  it("FR-006 any other failure gets the same answer, whatever the cause", () => {
    for (const status of [400, 401, 422, 500, undefined]) {
      expect(signInError({ status })).toBe("invalid");
    }
  });
});
