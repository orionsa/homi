import { describe, expect, it } from "vitest";

import { withLabels } from "../../../../tests/assistant/labels";
import { MESSAGES, NOW, TIME_ZONE } from "../../../../tests/assistant/messages";
import { findLabel, NAMES, summaryOf } from "../check/summary";
import { readingSchema } from "../reading/schema";
import { planOf } from "./plan";

/**
 * The whole set of made-up messages (SC-001) through Homi's own rules: when the
 * AI reads a message well, this is what's added or asked. How well a real AI
 * reads them is measured with `npm run assistant:check`.
 */
describe("the set of household messages", () => {
  it("016 SC-001 has at least 50, most of them in Hebrew, each once", () => {
    expect(MESSAGES.length).toBeGreaterThanOrEqual(50);
    const hebrew = MESSAGES.filter(
      ({ text }) => (text.match(/[א-ת]/g)?.length ?? 0) > text.length / 2,
    );
    expect(hebrew.length).toBeGreaterThan(MESSAGES.length / 2);
    expect(new Set(MESSAGES.map(({ text }) => text)).size).toBe(MESSAGES.length);
  });

  it.each(MESSAGES)("016 AC-2.1 $text", ({ text, reading, expect: expected }) => {
    const read = readingSchema.parse(withLabels(reading, findLabel));
    const plan = planOf(read, {
      names: NAMES,
      message: text,
      now: new Date(NOW),
      timeZone: TIME_ZONE,
    });
    expect(summaryOf(plan)).toEqual(expected);
  });
});
