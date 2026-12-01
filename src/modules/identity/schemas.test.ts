import { describe, expect, it } from "vitest";

import { updateMyPreferencesSchema } from "./schemas";

describe("updateMyPreferencesSchema", () => {
  it("accepts a language, a theme or both", () => {
    expect(updateMyPreferencesSchema.parse({ language: "en" })).toEqual({ language: "en" });
    expect(updateMyPreferencesSchema.parse({ theme: "dark" })).toEqual({ theme: "dark" });
    expect(updateMyPreferencesSchema.parse({ language: "he", theme: "system" })).toEqual({
      language: "he",
      theme: "system",
    });
  });

  it("refuses unknown values, other fields and an empty change", () => {
    expect(() => updateMyPreferencesSchema.parse({ language: "fr" })).toThrow();
    expect(() => updateMyPreferencesSchema.parse({ theme: "auto" })).toThrow();
    expect(() => updateMyPreferencesSchema.parse({ language: "en", role: "admin" })).toThrow();
    expect(() => updateMyPreferencesSchema.parse({})).toThrow(/Nothing to change/);
  });
});
