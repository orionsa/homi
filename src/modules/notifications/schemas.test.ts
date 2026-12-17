import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  actionsSchema,
  authKeySchema,
  endpointSchema,
  linkSchema,
  notificationTypeSchema,
  p256dhSchema,
  quietPeriodSchema,
  settingTypeSchema,
  timeOfDaySchema,
} from "./schemas";

describe("device addresses (research R10)", () => {
  it("accepts the four push services", () => {
    for (const endpoint of [
      "https://fcm.googleapis.com/fcm/send/abc:APA91b",
      "https://web.push.apple.com/QGuQyavXutnMcu",
      "https://api.push.apple.com/3/device/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/gAAAAA",
      "https://wns2-par02p.notify.windows.com/w/?token=BQYAAAB",
    ]) {
      expect(endpointSchema.safeParse(endpoint).success, endpoint).toBe(true);
    }
  });

  it("refuses any other address", () => {
    for (const endpoint of [
      "https://push.example.com/send/abc",
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com.example.com/fcm/send/abc",
      "https://user@fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com:8443/fcm/send/abc",
      "https://evilpush.apple.com.attacker.net/x",
      "https://push.apple.com/x",
      "https://fcm.googleapis.com/",
      `https://fcm.googleapis.com/${"a".repeat(2000)}`,
    ]) {
      expect(endpointSchema.safeParse(endpoint).success, endpoint).toBe(false);
    }
  });

  it("checks the browser's keys are base64url", () => {
    // Made up at run time: key-shaped text is never committed (the secret scan).
    const p256dh = randomBytes(65).toString("base64url");
    const auth = randomBytes(16).toString("base64url");
    expect(p256dhSchema.safeParse(p256dh).success).toBe(true);
    expect(p256dhSchema.safeParse(`${p256dh.slice(0, 40)}-_`).success).toBe(true);
    expect(authKeySchema.safeParse(auth).success).toBe(true);
    expect(authKeySchema.safeParse(`${auth}==`).success).toBe(true);
    expect(p256dhSchema.safeParse("not base64!").success).toBe(false);
    expect(authKeySchema.safeParse("").success).toBe(false);
    expect(authKeySchema.safeParse("a".repeat(101)).success).toBe(false);
  });
});

describe("notifications", () => {
  it("a type is one of the catalog's; a setting is not test or summary", () => {
    expect(notificationTypeSchema.safeParse("task_asked").success).toBe(true);
    expect(notificationTypeSchema.safeParse("summary").success).toBe(true);
    expect(notificationTypeSchema.safeParse("task_moved").success).toBe(false);
    expect(settingTypeSchema.safeParse("going_shopping").success).toBe(true);
    expect(settingTypeSchema.safeParse("test").success).toBe(false);
    expect(settingTypeSchema.safeParse("summary").success).toBe(false);
  });

  it("a link is a path inside Homi", () => {
    for (const link of ["/", "/tasks/abc", "/notifications?n=1"]) {
      expect(linkSchema.safeParse(link).success, link).toBe(true);
    }
    for (const link of [
      "https://example.com/",
      "//example.com",
      "/\\example.com",
      "tasks",
      "",
      "/\t/example.com",
      "/\n/example.com",
      "/ /example.com",
      "/tasks\u0000",
    ]) {
      expect(linkSchema.safeParse(link).success, link).toBe(false);
    }
  });

  it("buttons are up to 3 of the known actions", () => {
    expect(actionsSchema.safeParse(["accept", "decline"]).success).toBe(true);
    expect(actionsSchema.safeParse(["accept", "delete"]).success).toBe(false);
    expect(actionsSchema.safeParse(["accept", "decline", "take", "done"]).success).toBe(false);
  });
});

describe("quiet periods (AC-5.3)", () => {
  it("accepts every day from a time to a time, and from a day and time to a day and time", () => {
    expect(
      quietPeriodSchema.safeParse({
        startDay: null,
        startTime: "22:00",
        endDay: null,
        endTime: "07:00",
      }).success,
    ).toBe(true);
    expect(
      quietPeriodSchema.safeParse({ startDay: 5, startTime: "17:00", endDay: 6, endTime: "20:00" })
        .success,
    ).toBe(true);
    expect(
      quietPeriodSchema.safeParse({ startDay: 3, startTime: "22:00", endDay: 3, endTime: "21:00" })
        .success,
    ).toBe(true);
  });

  it("refuses a period with one day, a bad day or time, or no length", () => {
    for (const period of [
      { startDay: 5, startTime: "17:00", endDay: null, endTime: "20:00" },
      { startDay: 7, startTime: "17:00", endDay: 1, endTime: "20:00" },
      { startDay: null, startTime: "24:00", endDay: null, endTime: "07:00" },
      { startDay: null, startTime: "7:00", endDay: null, endTime: "08:00" },
      { startDay: null, startTime: "22:00", endDay: null, endTime: "22:00" },
      { startDay: 3, startTime: "22:00", endDay: 3, endTime: "22:00" },
    ]) {
      expect(quietPeriodSchema.safeParse(period).success, JSON.stringify(period)).toBe(false);
    }
    expect(timeOfDaySchema.safeParse("23:59").success).toBe(true);
  });
});
