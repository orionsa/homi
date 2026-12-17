import { describe, expect, it } from "vitest";

import { MAX_ATTEMPTS, nextAttemptAt, RETRY_MINUTES } from "./retry";

describe("the retry plan (research R4)", () => {
  const failedAt = new Date("2026-12-17T10:00:00Z");
  const after = (minutes: number) => new Date(failedAt.getTime() + minutes * 60_000);

  it("tries again 1, 5, 15 and 60 minutes after each failure", () => {
    expect(RETRY_MINUTES).toEqual([1, 5, 15, 60]);
    expect(nextAttemptAt(1, failedAt)).toEqual(after(1));
    expect(nextAttemptAt(2, failedAt)).toEqual(after(5));
    expect(nextAttemptAt(3, failedAt)).toEqual(after(15));
    expect(nextAttemptAt(4, failedAt)).toEqual(after(60));
  });

  it("gives up after the fifth attempt, as the database allows", () => {
    expect(MAX_ATTEMPTS).toBe(5);
    expect(nextAttemptAt(5, failedAt)).toBeNull();
    expect(nextAttemptAt(6, failedAt)).toBeNull();
  });

  it("has no next attempt before a first failure", () => {
    expect(nextAttemptAt(0, failedAt)).toBeNull();
    expect(nextAttemptAt(1.5, failedAt)).toBeNull();
  });
});
