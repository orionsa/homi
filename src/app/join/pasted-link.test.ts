import { describe, expect, it } from "vitest";

import { tokenFromPasted } from "./pasted-link";

const token = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJ_-01234";

describe("tokenFromPasted", () => {
  it("002 AC-2.7 finds the token in a link, a shared message or on its own", () => {
    expect(tokenFromPasted(`https://homi.example/join/${token}`)).toBe(token);
    expect(tokenFromPasted(`  הצטרפו לבית שלנו בהומי: https://homi.example/join/${token}\n`)).toBe(
      token,
    );
    expect(tokenFromPasted(token)).toBe(token);
  });

  it("finds nothing in other text", () => {
    expect(tokenFromPasted("")).toBeNull();
    expect(tokenFromPasted("hello")).toBeNull();
    expect(tokenFromPasted("https://homi.example/join/short")).toBeNull();
    expect(tokenFromPasted(`https://homi.example/join/${token}x`)).toBeNull();
  });
});
