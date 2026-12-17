import { describe, expect, it } from "vitest";

import en from "../../../messages/en.json";
import he from "../../../messages/he.json";

import {
  fromDatabaseError,
  NOTIFICATION_ERROR_CODES,
  NotificationError,
  refusalsAsNotificationErrors,
} from "./errors";

describe("notifications errors", () => {
  it("every code has a message in both languages", () => {
    for (const code of NOTIFICATION_ERROR_CODES) {
      expect(en.notificationsErrors[code], code).toBeTruthy();
      expect(he.notificationsErrors[code], code).toBeTruthy();
    }
    expect(Object.keys(en.notificationsErrors).sort()).toEqual(
      [...NOTIFICATION_ERROR_CODES].sort(),
    );
    expect(Object.keys(he.notificationsErrors).sort()).toEqual(
      [...NOTIFICATION_ERROR_CODES].sort(),
    );
  });

  it("turns the database's refusals into codes, without its text", () => {
    expect(
      fromDatabaseError({ code: "42501", message: "new row violates row-level security" }),
    ).toEqual(new NotificationError("not-allowed"));
    expect(fromDatabaseError({ code: "23503" })).toEqual(new NotificationError("not-found"));
    expect(
      fromDatabaseError({ code: "23514", constraint_name: "push_subscriptions_endpoint_check" }),
    ).toEqual(new NotificationError("invalid"));
    expect(fromDatabaseError({ code: "23514", constraint_name: "has_a_length" })).toEqual(
      new NotificationError("invalid"),
    );
    expect(
      fromDatabaseError({ code: "23514", message: "A person has at most 10 quiet periods" }),
    ).toEqual(new NotificationError("invalid"));
    expect(new NotificationError("not-allowed").message).not.toMatch(/row-level|security/);
  });

  it("leaves a broken rule of the module's own as a real fault", () => {
    expect(fromDatabaseError({ code: "23514", constraint_name: "queue_link_check" })).toBeNull();
    expect(
      fromDatabaseError({ code: "23514", constraint_name: "actor_is_not_recipient" }),
    ).toBeNull();
    expect(fromDatabaseError(new Error("boom"))).toBeNull();
    expect(fromDatabaseError("text")).toBeNull();
  });

  it("refusalsAsNotificationErrors rethrows refusals as codes and faults as they are", async () => {
    await expect(
      refusalsAsNotificationErrors(() => Promise.reject({ code: "23503" })),
    ).rejects.toEqual(new NotificationError("not-found"));
    const fault = new Error("connection lost");
    await expect(refusalsAsNotificationErrors(() => Promise.reject(fault))).rejects.toBe(fault);
    await expect(refusalsAsNotificationErrors(() => Promise.resolve(3))).resolves.toBe(3);
  });
});
