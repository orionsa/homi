import { createCipheriv, randomBytes, randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { open, seal, tokenKeyFrom, TokenUnreadableError } from "./token-crypto";

const key = randomBytes(32);
const binding = {
  purpose: "drive" as const,
  connectionId: randomUUID(),
  memberId: randomUUID(),
};
const token = `made-up-${randomUUID()}`;

describe("encrypting a Google token", () => {
  it("011 AC-6.6 a sealed token opens only with its own key, connection and member", () => {
    const secret = seal(token, key, binding);
    expect(open(secret, key, binding)).toBe(token);

    expect(() => open(secret, randomBytes(32), binding)).toThrow(TokenUnreadableError);
    expect(() => open(secret, key, { ...binding, connectionId: randomUUID() })).toThrow(
      TokenUnreadableError,
    );
    expect(() => open(secret, key, { ...binding, memberId: randomUUID() })).toThrow(
      TokenUnreadableError,
    );
  });

  it("013 AC-6.7 a calendar's token opens only as a calendar's, for its own connection and member", () => {
    const calendar = { ...binding, purpose: "calendar" as const };
    const secret = seal(token, key, calendar);
    expect(open(secret, key, calendar)).toBe(token);
    for (const other of [
      binding,
      { ...calendar, connectionId: randomUUID() },
      { ...calendar, memberId: randomUUID() },
    ]) {
      expect(() => open(secret, key, other)).toThrow(TokenUnreadableError);
    }
    expect(() => open(seal(token, key, binding), key, calendar)).toThrow(TokenUnreadableError);
  });

  it("an export's token stored before spec 013 still opens", () => {
    // Written out as the code did then, so a change of the format is noticed.
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(
      Buffer.from(`homi-drive-token:1:${binding.connectionId}:${binding.memberId}`, "utf8"),
    );
    const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
    const stored = Buffer.concat([Buffer.from([1]), iv, cipher.getAuthTag(), ciphertext]);
    expect(open(stored, key, binding)).toBe(token);
  });

  it("011 AC-6.6 the sealed value never shows the token, and differs each time", () => {
    const first = seal(token, key, binding);
    const second = seal(token, key, binding);
    expect(first.includes(Buffer.from(token))).toBe(false);
    expect(first.equals(second)).toBe(false);
    expect(first.subarray(1, 13).equals(second.subarray(1, 13))).toBe(false);
  });

  it("a changed byte anywhere, another version or a cut value doesn't open", () => {
    const secret = seal(token, key, binding);
    for (let index = 0; index < secret.length; index += 1) {
      const changed = Buffer.from(secret);
      changed[index]! ^= 1;
      expect(() => open(changed, key, binding), `byte ${index}`).toThrow(TokenUnreadableError);
    }
    expect(() => open(secret.subarray(0, 29), key, binding)).toThrow(TokenUnreadableError);
    expect(() => open(Buffer.alloc(0), key, binding)).toThrow(TokenUnreadableError);
  });

  it("the error holds nothing of the token", () => {
    try {
      open(seal(token, key, binding), randomBytes(32), binding);
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain(token);
      expect((error as Error).cause).toBeUndefined();
    }
  });

  it("reads the key setting: 32 bytes in base64, and nothing else", () => {
    expect(tokenKeyFrom(key.toString("base64")).equals(key)).toBe(true);
    expect(() => tokenKeyFrom(randomBytes(16).toString("base64"))).toThrow(/32 bytes/);
    expect(() => tokenKeyFrom("")).toThrow(/32 bytes/);
  });
});
