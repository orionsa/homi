import { describe, expect, it } from "vitest";

import { NAMES } from "../check/summary";
import type { ReadDay } from "../reading/schema";
import type { WaitingThing } from "../schemas";
import { amountOf, typedAmount } from "./amount";
import { addedMessage, parts, questionMessage } from "./answer";
import { dayOf, type DayContext } from "./day";
import { byButton, byText } from "./reply";
import { clockTime, typedTime } from "./time";

// Spec 016: the pure rules behind the assistant, at their edges. Whole messages
// are in messages.test.ts.

describe("days", () => {
  /** Wednesday, 10:00 in Israel. */
  const WEDNESDAY = "2027-01-06T08:00:00Z";
  const on = (read: ReadDay, more: Partial<DayContext> = {}) =>
    dayOf(read, {
      now: new Date(WEDNESDAY),
      timeZone: "Asia/Jerusalem",
      looks: "ahead",
      ...more,
    });
  const weekday = (name: string, nextWeek = false) =>
    ({ kind: "weekday", weekday: name, nextWeek }) as ReadDay;
  const date = (day: number, month: number, year = 0): ReadDay => ({
    kind: "date",
    day,
    month,
    year,
  });

  it("016 AC-2.3 a weekday is the nearest one to come, today included until its time", () => {
    expect(on(weekday("thursday"))).toBe("2027-01-07");
    expect(on(weekday("tuesday"))).toBe("2027-01-12");
    expect(on(weekday("wednesday"))).toBe("2027-01-06");
    expect(on(weekday("wednesday"), { time: "16:00" })).toBe("2027-01-06");
    expect(on(weekday("wednesday"), { time: "09:00" })).toBe("2027-01-13");
  });

  it("016 AC-2.3 next week starts on Sunday", () => {
    expect(on(weekday("sunday", true))).toBe("2027-01-10");
    expect(on(weekday("thursday", true))).toBe("2027-01-14");
  });

  it("016 AC-2.3 something paid is behind: the last such day, today included", () => {
    expect(on(weekday("tuesday"), { looks: "back" })).toBe("2027-01-05");
    expect(on(weekday("wednesday"), { looks: "back" })).toBe("2027-01-06");
    expect(on(date(20, 12), { looks: "back" })).toBe("2026-12-20");
  });

  it("016 AC-2.3 today is the house's day, not the server's", () => {
    const lateEvening = new Date("2027-01-06T22:30:00Z");
    expect(on({ kind: "in-days", days: 0 }, { now: lateEvening })).toBe("2027-01-07");
    expect(on({ kind: "in-days", days: 1 }, { now: lateEvening })).toBe("2027-01-08");
  });

  it("016 AC-2.3 a date without a year is the next one; 29 February waits for its year", () => {
    expect(on(date(5, 1))).toBe("2028-01-05");
    expect(on(date(6, 1))).toBe("2027-01-06");
    expect(on(date(29, 2))).toBe("2028-02-29");
    expect(on(date(5, 2, 27))).toBe("2027-02-05");
  });

  it("016 AC-6.2 a day that doesn't exist is refused", () => {
    for (const wrong of [date(31, 2), date(0, 1), date(5, 13), date(29, 2, 2027), date(-1, -1)]) {
      expect(on(wrong)).toBe("invalid");
    }
  });
});

describe("times", () => {
  it("016 AC-2.3 1 to 7 is the afternoon, unless the message says otherwise", () => {
    expect(clockTime(4, 0, "not-said", "at 4")).toBe("16:00");
    expect(clockTime(7, 30, "not-said", "7:30")).toBe("19:30");
    expect(clockTime(8, 0, "not-said", "at 8")).toBe("08:00");
    expect(clockTime(7, 0, "morning")).toBe("07:00");
    expect(clockTime(7, 30, "not-said", "07:30")).toBe("07:30");
    expect(clockTime(16, 30, "not-said")).toBe("16:30");
    expect(clockTime(9, 0, "evening")).toBe("21:00");
    expect(clockTime(12, 0, "night")).toBe("00:00");
    expect(clockTime(2, 0, "night")).toBe("02:00");
    expect(clockTime(12, 0, "afternoon")).toBe("12:00");
    expect(clockTime(25, 0, "not-said")).toBeNull();
    expect(clockTime(10, 75, "not-said")).toBeNull();
  });

  it("016 AC-3.4 a typed time is read without the AI", () => {
    expect(["16:30", "4", "at 4:30", "ב-5", "בשעה 17:00", "7am", "9 pm"].map(typedTime)).toEqual([
      "16:30",
      "16:00",
      "16:30",
      "17:00",
      "17:00",
      "07:00",
      "21:00",
    ]);
    expect(["soon", "4 people", "25:00", ""].map(typedTime)).toEqual([null, null, null, null]);
  });
});

describe("amounts", () => {
  const read = (amount: string, amountWritten = amount, currency: "ILS" | "other" = "ILS") => ({
    amount,
    amountWritten,
    currency,
  });

  it("016 AC-3.1 only an amount whose digits are in the message is saved without asking", () => {
    expect(amountOf(read("240"), "paid 240 at the super")).toEqual({
      kind: "written",
      agorot: 24000,
    });
    expect(amountOf(read("1200"), "שילמתי 1,200 על הרכב")).toMatchObject({ agorot: 120000 });
    expect(amountOf(read("85.50"), "85.50 pizza")).toMatchObject({ kind: "written", agorot: 8550 });
    // Part of a longer number isn't an amount that was written.
    expect(amountOf(read("24"), "paid 240")).toEqual({ kind: "check", agorot: 2400 });
  });

  it("016 AC-3.1 one in words is checked, and one that was made up is asked about", () => {
    expect(amountOf(read("200", "מאתיים"), "שילמתי מאתיים")).toEqual({
      kind: "check",
      agorot: 20000,
    });
    const ask = { kind: "ask", otherCurrency: false };
    expect(amountOf(read("200", "two hundred"), "paid for pizza")).toEqual(ask);
    expect(amountOf(read(""), "paid for pizza")).toEqual(ask);
    expect(amountOf(read("-5"), "paid -5")).toEqual(ask);
    expect(amountOf(read("50", "50", "other"), "paid 50 dollars")).toEqual({
      kind: "ask",
      otherCurrency: true,
    });
  });

  it("016 AC-3.4 a typed amount is read without the AI, with or without the currency", () => {
    expect(["350", "₪350", "350 שקל", '1,200 ש"ח', "85.5 ils"].map(typedAmount)).toEqual([
      35000, 35000, 35000, 120000, 8550,
    ]);
    expect(["a lot", "0", "-5", "", "₪"].map(typedAmount)).toEqual([null, null, null, null, null]);
  });
});

describe("answers to a question", () => {
  const thing = (missing: WaitingThing["missing"]): WaitingThing => ({
    draft: {
      kind: "task",
      title: "Judo",
      day: "2027-01-07",
      time: null,
      assigneeId: null,
      forWhom: [],
    },
    missing,
  });
  const who = thing([
    { asksFor: "person", part: "assignee", name: null, options: ["נועה", "דן"] },
  ] as WaitingThing["missing"]);

  it("016 AC-3.2 a button that isn't there, or isn't one of the question's, is no answer", () => {
    expect(byButton(who, 0)).toMatchObject({ draft: { assigneeId: "נועה" }, missing: [] });
    expect(byButton(who, 2)).toMatchObject({ draft: { assigneeId: null } });
    for (const wrong of [3, -1, 99, 0.5]) expect(byButton(who, wrong)).toBeNull();
  });

  it("016 AC-3.4 a name written whole is an answer, a kid isn't one who can do it", () => {
    expect(byText(who, " נועה ", NAMES)).toMatchObject({ draft: { assigneeId: "נועה" } });
    expect(byText(who, "nobody", NAMES)).toMatchObject({ draft: { assigneeId: null } });
    expect(byText(who, "me", NAMES)).toMatchObject({ draft: { assigneeId: NAMES.writerId } });
    const kid = NAMES.members.find(({ role }) => role === "kid")!;
    expect(byText(who, kid.name, NAMES)).toBeNull();
    expect(byText(who, "whoever", NAMES)).toBeNull();
  });
});

describe("what the bot writes", () => {
  it("016 AC-2.1 a long answer is cut at a line or a comma, and nothing is lost", () => {
    expect(parts("short")).toEqual(["short"]);
    const long = Array.from({ length: 100 }, (_, n) => `item number ${n}`).join(", ");
    const cut = parts(long, 200);
    expect(cut.length).toBeGreaterThan(5);
    for (const part of cut) expect(part.length).toBeLessThanOrEqual(200);
    expect(cut.join(" ")).toBe(long);
    expect(parts("x".repeat(450), 200).map(({ length }) => length)).toEqual([200, 200, 50]);
  });

  it("016 AC-2.10 links stay inside Homi, whatever a name holds", () => {
    const { text, buttons } = addedMessage(
      [
        {
          kind: "task",
          id: "11111111-0000-4000-8000-000000000001",
          title: "<b>see</b> https://evil.example [x](y)",
          day: null,
          time: null,
          assignee: null,
          forWhom: [],
        },
      ],
      [],
      {
        language: "en",
        appUrl: "https://homi.example",
        messageId: "11111111-0000-4000-8000-000000000002",
      },
    );
    expect(text).toContain("<b>see</b>");
    for (const button of buttons.flat()) {
      if ("url" in button) expect(button.url).toMatch(/^https:\/\/homi\.example\//);
    }
  });

  it("016 AC-3.2 a button's data fits Telegram's 64 bytes and has no name in it", () => {
    const questionId = "11111111-0000-4000-8000-000000000003";
    const many = Array.from({ length: 12 }, (_, n) => `member-${n}`);
    const { buttons } = questionMessage(
      {
        draft: {
          kind: "task",
          title: "Judo",
          day: null,
          time: null,
          assigneeId: null,
          forWhom: [],
        },
        missing: [{ asksFor: "person", part: "assignee", name: null, options: many }],
      } as WaitingThing,
      questionId,
      {
        language: "he",
        names: {
          ...NAMES,
          members: many.map((id) => ({ id, name: `Name of ${id}`, role: "adult" as const })),
        },
      },
    );
    for (const button of buttons.flat()) {
      if (!("press" in button)) throw new Error("only answers");
      expect(Buffer.byteLength(button.press)).toBeLessThanOrEqual(64);
      expect(button.press).not.toContain("ame");
    }
  });
});
