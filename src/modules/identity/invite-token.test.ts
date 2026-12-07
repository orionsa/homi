import { describe, expect, it } from "vitest";

import { hashInviteToken, isInviteTokenShape, makeInviteToken } from "./invite-token";

describe("invite tokens", () => {
  it("002 AC-3.1 a link's token is 256 random bits, and only its 32-byte hash is stored", () => {
    const token = makeInviteToken();
    expect(isInviteTokenShape(token)).toBe(true);
    expect(makeInviteToken()).not.toBe(token);
    expect(hashInviteToken(token)).toHaveLength(32);
    expect(hashInviteToken(token).equals(hashInviteToken(token))).toBe(true);
    expect(hashInviteToken(token).toString("base64url")).not.toBe(token);
  });

  it("recognises only token-shaped strings", () => {
    expect(isInviteTokenShape("short")).toBe(false);
    expect(isInviteTokenShape(`${"a".repeat(42)}/`)).toBe(false);
    expect(isInviteTokenShape("a".repeat(43))).toBe(true);
  });
});
