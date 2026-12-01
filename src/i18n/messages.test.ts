import { describe, expect, it } from "vitest";

import en from "../../messages/en.json";
import he from "../../messages/he.json";

/** Every key path in a messages file, for example "errors.title". */
function keyPaths(messages: object, prefix = ""): string[] {
  return Object.entries(messages).flatMap(([key, value]) =>
    typeof value === "object" && value !== null
      ? keyPaths(value, `${prefix}${key}.`)
      : [`${prefix}${key}`],
  );
}

function values(messages: object): unknown[] {
  return Object.values(messages).flatMap((value) =>
    typeof value === "object" && value !== null ? values(value) : [value],
  );
}

describe("messages", () => {
  it("AC-1.3 Hebrew and English have exactly the same texts", () => {
    expect(keyPaths(he).sort()).toEqual(keyPaths(en).sort());
  });

  it("every text is a non-empty string", () => {
    for (const value of [...values(he), ...values(en)]) {
      expect(typeof value).toBe("string");
      expect((value as string).trim()).not.toBe("");
    }
  });

  it("Hebrew texts are in Hebrew", () => {
    for (const value of values(he)) {
      expect(value as string).toMatch(/[֐-׿]/);
    }
  });
});
