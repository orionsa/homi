import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import { open, seal } from "./token-crypto";
import { MAX_VISIT_LENGTH, openVisit, sealVisit, VISIT_MINUTES } from "./visit";

const key = randomBytes(32);
const now = new Date("2027-01-10T10:00:00Z");
const minutesLater = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
const memberId = "member-1";
const visit = { accessToken: "made-up-access", fileId: "f".repeat(30) };
const sealed = (expiresAt = minutesLater(60)) =>
  sealVisit({ ...visit, memberId, expiresAt }, key, now)!;

describe("an import's short access", () => {
  it("015 AC-7.3 the short access ends, and is only its member's", () => {
    const value = sealed();
    expect(openVisit(value, { memberId, now }, key)).toEqual(visit);
    expect(openVisit(value, { memberId, now: minutesLater(VISIT_MINUTES - 1) }, key)).toEqual(
      visit,
    );
    expect(openVisit(value, { memberId, now: minutesLater(VISIT_MINUTES) }, key)).toBeNull();
    // Google's access ends sooner than usual: so does Homi's.
    expect(openVisit(sealed(minutesLater(5)), { memberId, now: minutesLater(5) }, key)).toBeNull();

    expect(openVisit(value, { memberId: "member-2", now }, key)).toBeNull();
    expect(openVisit(value, { memberId, now }, randomBytes(32))).toBeNull();
  });

  it("a changed, cut or empty value opens as nothing, and none of it shows", () => {
    const value = sealed();
    const changed = `${value.slice(0, 50)}${value[50] === "A" ? "B" : "A"}${value.slice(51)}`;
    for (const wrong of [changed, value.slice(0, -4), "", "not ours", "a.b.c"]) {
      expect(openVisit(wrong, { memberId, now }, key), wrong).toBeNull();
    }
    for (const part of [visit.accessToken, visit.fileId, memberId]) {
      expect(Buffer.from(value, "base64url").toString("latin1")).not.toContain(part);
    }
  });

  it("a stored token of the export's or the calendar's can't pass for one, nor the other way", () => {
    const content = JSON.stringify({ ...visit, until: minutesLater(60).getTime() });
    for (const purpose of ["drive", "calendar"] as const) {
      const binding = { purpose, connectionId: "visit", memberId };
      const stored = seal(content, key, binding).toString("base64url");
      expect(openVisit(stored, { memberId, now }, key)).toBeNull();
      expect(() => open(Buffer.from(sealed(), "base64url"), key, binding)).toThrow();
    }
  });

  it("a value too long for a cookie is refused, not cut", () => {
    const long = (length: number) =>
      sealVisit(
        { ...visit, accessToken: "a".repeat(length), memberId, expiresAt: minutesLater(60) },
        key,
        now,
      );
    // Google says an access token can be up to 2,048 characters.
    expect(long(2_048)!.length).toBeLessThanOrEqual(MAX_VISIT_LENGTH);
    expect(long(MAX_VISIT_LENGTH)).toBeNull();
  });
});
