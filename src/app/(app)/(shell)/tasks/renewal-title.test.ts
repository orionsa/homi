import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import en from "../../../../../messages/en.json";
import he from "../../../../../messages/he.json";
import { RENEWAL_KINDS, type RenewalKind } from "@/modules/tasks";

import { renewalTitle, type RenewalTranslator } from "./renewal-title";

function title(locale: "en" | "he", name: string, renewalKind: RenewalKind | null) {
  const t = createTranslator({
    locale,
    messages: locale === "en" ? en : he,
    namespace: "tasks.renewal",
  }) as unknown as RenewalTranslator;
  return renewalTitle(t, { title: name, renewalKind });
}

/** The name as it's put in the words: isolated, so it keeps its own direction. */
const typed = (name: string) => `⁨${name}⁩`;

describe("a renewal task's title (spec 010)", () => {
  it("010 AC-4.5 gives each kind's words before the name, in Hebrew and English", () => {
    expect(title("en", "Car insurance", "renew")).toBe(`Renew: ${typed("Car insurance")}`);
    expect(title("en", "Mazda 3", "car_test")).toBe(`Car test: ${typed("Mazda 3")}`);
    expect(title("en", "Fridge", "warranty")).toBe(`Warranty ends: ${typed("Fridge")}`);
    expect(title("he", "ביטוח רכב", "renew")).toBe(`חידוש: ${typed("ביטוח רכב")}`);
    expect(title("he", "Mazda 3", "car_test")).toBe(`טסט: ${typed("Mazda 3")}`);
    expect(title("he", "מקרר", "warranty")).toBe(`סוף אחריות: ${typed("מקרר")}`);
  });

  it("has words for every kind in both languages", () => {
    for (const kind of RENEWAL_KINDS) {
      for (const locale of ["en", "he"] as const) {
        expect(title(locale, "X", kind)).not.toBe("X");
        expect(title(locale, "X", kind)).toContain(typed("X"));
      }
    }
  });

  it("shows an ordinary task's title exactly as typed", () => {
    expect(title("en", "Water the plants", null)).toBe("Water the plants");
    expect(title("he", "להשקות", null)).toBe("להשקות");
  });
});
