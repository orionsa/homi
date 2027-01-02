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
    // Language names are written in their own language in both files ("English").
    const ownLanguage = new Set(["profile.languages.en"]);
    // "{day}, {time}" puts values together and has no words of its own.
    const hasWords = (text: string) => /\p{L}/u.test(text.replace(/\{\w+\}/g, ""));
    const entries = (messages: object, prefix = ""): [string, unknown][] =>
      Object.entries(messages).flatMap(([key, value]) =>
        typeof value === "object" && value !== null
          ? entries(value, `${prefix}${key}.`)
          : [[`${prefix}${key}`, value] as [string, unknown]],
      );
    for (const [key, value] of entries(he)) {
      if (ownLanguage.has(key) || !hasWords(value as string)) continue;
      expect(value as string, key).toMatch(/[֐-׿]/);
    }
  });
});
