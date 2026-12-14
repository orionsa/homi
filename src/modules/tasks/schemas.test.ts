import { describe, expect, it } from "vitest";

import {
  commentBodySchema,
  declineReasonSchema,
  descriptionSchema,
  guestNameSchema,
  locationSchema,
  normalizeLine,
  repeatRuleSchema,
  timeSchema,
  titleSchema,
  trimText,
} from "./schemas";

describe("tasks input rules (data-model.md)", () => {
  it("a title is one line of 1–100 characters, spaces tidied", () => {
    expect(titleSchema.parse("  Fix   the\tsink ")).toBe("Fix the sink");
    expect(titleSchema.safeParse("   ").success).toBe(false);
    expect(titleSchema.safeParse("a".repeat(100)).success).toBe(true);
    expect(titleSchema.safeParse("a".repeat(101)).success).toBe(false);
  });

  it("treats the database's extra spaces as spaces too", () => {
    expect(normalizeLine("a\u0085b\u001fc")).toBe("a b c");
    expect(trimText("\u0085 two\nlines \u001c")).toBe("two\nlines");
  });

  it("a description keeps its lines; empty means none", () => {
    expect(descriptionSchema.parse("  one\n\ntwo  ")).toBe("one\n\ntwo");
    expect(descriptionSchema.parse("   ")).toBeNull();
    expect(descriptionSchema.safeParse("a".repeat(2001)).success).toBe(false);
  });

  it("a location is one line of up to 200 characters; empty means none", () => {
    expect(locationSchema.parse(" Herzl  1 ")).toBe("Herzl 1");
    expect(locationSchema.parse("")).toBeNull();
    expect(locationSchema.safeParse("a".repeat(201)).success).toBe(false);
  });

  it("a decline reason is up to 200 characters; a comment 1–1,000; a guest's name 1–60", () => {
    expect(declineReasonSchema.parse("")).toBeNull();
    expect(declineReasonSchema.safeParse("a".repeat(201)).success).toBe(false);
    expect(commentBodySchema.safeParse(" ").success).toBe(false);
    expect(commentBodySchema.safeParse("a".repeat(1001)).success).toBe(false);
    expect(guestNameSchema.parse(" Grandma ")).toBe("Grandma");
    expect(guestNameSchema.safeParse("a".repeat(61)).success).toBe(false);
  });

  it("a time is 24-hour HH:MM", () => {
    expect(timeSchema.safeParse("16:00").success).toBe(true);
    expect(timeSchema.safeParse("23:59").success).toBe(true);
    expect(timeSchema.safeParse("24:00").success).toBe(false);
    expect(timeSchema.safeParse("4:00").success).toBe(false);
  });

  it("a repeat rule has the fields its frequency needs and no others", () => {
    const start = { startsOn: "2026-12-13" };
    expect(
      repeatRuleSchema.safeParse({ ...start, frequency: "weekly", weekdays: [0, 3] }).success,
    ).toBe(true);
    expect(repeatRuleSchema.safeParse({ ...start, frequency: "weekly" }).success).toBe(false);
    expect(
      repeatRuleSchema.safeParse({ ...start, frequency: "weekly", weekdays: [1, 1] }).success,
    ).toBe(false);
    expect(
      repeatRuleSchema.safeParse({ ...start, frequency: "daily", weekdays: [1] }).success,
    ).toBe(false);
    expect(
      repeatRuleSchema.safeParse({ ...start, frequency: "monthly", monthDay: 31 }).success,
    ).toBe(true);
    expect(
      repeatRuleSchema.safeParse({ ...start, frequency: "monthly", monthWeek: 2, monthWeekday: 2 })
        .success,
    ).toBe(true);
    expect(repeatRuleSchema.safeParse({ ...start, frequency: "monthly" }).success).toBe(false);
    expect(
      repeatRuleSchema.safeParse({
        ...start,
        frequency: "monthly",
        monthDay: 5,
        monthWeek: 1,
        monthWeekday: 1,
      }).success,
    ).toBe(false);
    expect(
      repeatRuleSchema.safeParse({ ...start, frequency: "monthly", monthWeek: 2 }).success,
    ).toBe(false);
    expect(repeatRuleSchema.safeParse({ ...start, frequency: "daily", interval: 0 }).success).toBe(
      false,
    );
    expect(
      repeatRuleSchema.safeParse({
        ...start,
        frequency: "daily",
        endsOn: "2027-01-01",
        endCount: 5,
      }).success,
    ).toBe(false);
    expect(
      repeatRuleSchema.safeParse({ ...start, frequency: "daily", endsOn: "2026-12-12" }).success,
    ).toBe(false);
    expect(repeatRuleSchema.parse({ ...start, frequency: "yearly" }).interval).toBe(1);
  });
});
