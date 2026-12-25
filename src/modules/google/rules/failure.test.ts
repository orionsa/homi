import { describe, expect, it } from "vitest";

import { afterFailure } from "./failure";

describe("what a failed refresh does", () => {
  it("011 AC-4.1 a missing or trashed spreadsheet stops the copy", () => {
    expect(afterFailure("gone", 0)).toEqual({
      result: "gone",
      stop: true,
      endConnection: false,
      failedNights: 0,
      notify: true,
    });
  });

  it("011 AC-4.2 lost access stops the copy", () => {
    expect(afterFailure("access_lost", 2)).toEqual({
      result: "access_lost",
      stop: true,
      endConnection: true,
      failedNights: 2,
      notify: true,
    });
  });

  it("011 AC-4.3 a failed try waits for the next night, and only the third failed night notifies", () => {
    const nights = [];
    let failedNights = 0;
    for (let night = 1; night <= 5; night += 1) {
      const after = afterFailure("temporary", failedNights);
      failedNights = after.failedNights;
      nights.push({ night, failedNights, notify: after.notify });
      // It never stops by itself, however long Google is away.
      expect(after).toMatchObject({
        result: "temporary_failure",
        stop: false,
        endConnection: false,
      });
    }
    expect(nights).toEqual([
      { night: 1, failedNights: 1, notify: false },
      { night: 2, failedNights: 2, notify: false },
      { night: 3, failedNights: 3, notify: true },
      { night: 4, failedNights: 3, notify: false },
      { night: 5, failedNights: 3, notify: false },
    ]);
  });
});
