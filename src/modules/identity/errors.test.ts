import { describe, expect, it } from "vitest";

import { fromDatabaseError, IdentityError, refusalsAsIdentityErrors } from "./errors";

describe("fromDatabaseError", () => {
  it("turns the database's named refusals into identity errors", () => {
    const cases: [string, string][] = [
      ["HOMI_NOT_ALLOWED: only admins change other members", "not-allowed"],
      ["HOMI_NOT_ON_ALLOWLIST: not allowed to create a house", "not-on-allowlist"],
      ["HOMI_ALREADY_IN_HOUSE: already a member of a house", "already-in-house"],
      ["HOMI_INVITE_INVALID: this invite link no longer works", "invite-invalid"],
      ["HOMI_LAST_ADMIN: make another adult admin first", "last-admin"],
      ["HOMI_ONLY_LOGIN: the only member with a login can't leave", "only-login"],
      ["HOMI_NOT_RESTORABLE: this house can't be restored here", "not-restorable"],
      ["HOMI_INVALID: a birth date can't be in the future", "invalid"],
    ];
    for (const [message, code] of cases) {
      expect(fromDatabaseError({ code: "42501", message })?.code, message).toBe(code);
    }
  });

  it("treats permission and check refusals as not allowed and invalid", () => {
    expect(
      fromDatabaseError({ code: "42501", message: "new row violates row-level security policy" })
        ?.code,
    ).toBe("not-allowed");
    expect(
      fromDatabaseError({ code: "42501", message: "permission denied for table members" })?.code,
    ).toBe("not-allowed");
    expect(fromDatabaseError({ code: "23514", message: "violates check constraint" })?.code).toBe(
      "invalid",
    );
  });

  it("leaves real faults alone", () => {
    expect(fromDatabaseError({ code: "08006", message: "connection failure" })).toBeNull();
    expect(fromDatabaseError(new Error("boom"))).toBeNull();
    expect(fromDatabaseError(null)).toBeNull();
  });
});

describe("refusalsAsIdentityErrors", () => {
  it("throws an IdentityError for a refusal and the original error for anything else", async () => {
    await expect(
      refusalsAsIdentityErrors(async () => {
        throw { code: "42501", message: "HOMI_LAST_ADMIN: make another adult admin first" };
      }),
    ).rejects.toEqual(new IdentityError("last-admin"));
    const fault = new Error("connection lost");
    await expect(
      refusalsAsIdentityErrors(async () => {
        throw fault;
      }),
    ).rejects.toBe(fault);
    expect(await refusalsAsIdentityErrors(async () => 42)).toBe(42);
  });
});
