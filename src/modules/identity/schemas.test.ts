import { describe, expect, it } from "vitest";

import { looks } from "@/ui/looks";
import { palettes } from "@/ui/palettes";

import {
  accentPaletteSchema,
  createHouseSchema,
  houseEmojiSchema,
  lookSchema,
  setupStepSchema,
  updateHouseSchema,
  updateMyPreferencesSchema,
  updateMyProfileSchema,
} from "./schemas";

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

describe("spec 002 inputs", () => {
  it("the accent palettes are the UI's six", () => {
    expect(accentPaletteSchema.options).toEqual([...palettes]);
  });

  it("012 AC-2.1 the looks are the UI's two, and any other is refused", () => {
    expect(lookSchema.options).toEqual([...looks]);
    expect(updateHouseSchema.parse({ look: "night" })).toEqual({ look: "night" });
    expect(() => updateHouseSchema.parse({ look: "teal" })).toThrow();
    expect(() =>
      createHouseSchema.parse({ name: "X", displayName: "Dana", color: 3, look: "teal" }),
    ).toThrow();
  });

  it("createHouseSchema trims names, defaults the emoji, palette and look, and checks lengths", () => {
    expect(
      createHouseSchema.parse({ name: "  Cohen house ", displayName: " Dana ", color: 3 }),
    ).toEqual({
      name: "Cohen house",
      emoji: null,
      accentPalette: "teal",
      look: "ocean",
      displayName: "Dana",
      color: 3,
    });
    expect(() => createHouseSchema.parse({ name: "   ", displayName: "Dana", color: 3 })).toThrow();
    expect(() =>
      createHouseSchema.parse({ name: "x".repeat(61), displayName: "Dana", color: 3 }),
    ).toThrow();
    expect(() =>
      createHouseSchema.parse({ name: "X", displayName: "x".repeat(41), color: 3 }),
    ).toThrow();
    expect(() => createHouseSchema.parse({ name: "X", displayName: "Dana", color: 13 })).toThrow();
    expect(() =>
      createHouseSchema.parse({ name: "X", displayName: "Dana", color: 3, role: "admin" }),
    ).toThrow();
  });

  it("a house emoji is one emoji or none", () => {
    expect(houseEmojiSchema.parse("🏡")).toBe("🏡");
    expect(houseEmojiSchema.parse(null)).toBeNull();
    expect(() => houseEmojiSchema.parse("🏡🏡")).toThrow();
    expect(() => houseEmojiSchema.parse("home")).toThrow();
  });

  it("updateMyProfileSchema takes any of name, colour, language and look, and nothing else", () => {
    expect(updateMyProfileSchema.parse({ displayName: " Sam ", color: 9 })).toEqual({
      displayName: "Sam",
      color: 9,
    });
    expect(() => updateMyProfileSchema.parse({})).toThrow(/Nothing to change/);
    expect(() => updateMyProfileSchema.parse({ role: "admin" })).toThrow();
    expect(() => updateMyProfileSchema.parse({ photoPath: "x" })).toThrow();
  });

  it("the setup steps are you and members, spec 003's money, spec 005's shopping and spec 008's notifications", () => {
    expect(setupStepSchema.options).toEqual([
      "you",
      "members",
      "money",
      "shopping",
      "notifications",
    ]);
  });
});
