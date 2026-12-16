import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import en from "../../../../../messages/en.json";
import he from "../../../../../messages/he.json";
import type { RepeatRule } from "@/modules/tasks";

import { choiceFromRule, parseRepeatChoice, ruleFromChoice } from "./repeat-form";
import { repeatWords, type RepeatTranslator } from "./repeat-words";

function words(locale: "en" | "he", rule: RepeatRule, rotation: string[] = []) {
  const t = createTranslator({
    locale,
    messages: locale === "en" ? en : he,
    namespace: "tasks.repeat",
  }) as unknown as RepeatTranslator;
  return repeatWords(rule, rotation, t, locale);
}

const start = "2027-03-09"; // a Tuesday, the second of the month

describe("a repeating task's rule in words", () => {
  it("007 AC-9.1 says the rule and the rotation as a person would", () => {
    expect(
      words("en", { frequency: "weekly", interval: 1, weekdays: [3, 0], startsOn: start }, [
        "Dana",
        "Avi",
      ]),
    ).toBe("Every Sunday and Wednesday, rotating between Dana and Avi");
    expect(
      words("he", { frequency: "weekly", interval: 1, weekdays: [0, 3], startsOn: start }, [
        "דנה",
        "אבי",
      ]),
    ).toBe("בכל יום ראשון ויום רביעי, בתורות בין דנה ואבי");
  });

  it("covers every kind of rule and end", () => {
    expect(words("en", { frequency: "daily", interval: 1, startsOn: start })).toBe("Every day");
    expect(words("en", { frequency: "daily", interval: 3, startsOn: start, endCount: 5 })).toBe(
      "Every 3 days, 5 times",
    );
    expect(words("en", { frequency: "weekly", interval: 2, weekdays: [5], startsOn: start })).toBe(
      "Every 2 weeks on Friday",
    );
    expect(
      words("en", {
        frequency: "monthly",
        interval: 1,
        monthDay: 31,
        startsOn: start,
        endsOn: "2027-12-31",
      }),
    ).toBe("Every month on day 31, until 31/12/2027");
    expect(
      words("en", {
        frequency: "monthly",
        interval: 1,
        monthWeek: 2,
        monthWeekday: 2,
        startsOn: start,
      }),
    ).toBe("Every month on the second Tuesday");
    expect(words("en", { frequency: "yearly", interval: 1, startsOn: start })).toBe(
      "Every year on March 9",
    );
    expect(words("he", { frequency: "daily", interval: 2, startsOn: start })).toBe("כל יומיים");
    expect(
      words("he", {
        frequency: "monthly",
        interval: 1,
        monthWeek: 2,
        monthWeekday: 2,
        startsOn: start,
      }),
    ).toBe("כל חודש, ביום שלישי השני בחודש");
  });

  it("a rotation of one person isn't a rotation", () => {
    expect(words("en", { frequency: "daily", interval: 1, startsOn: start }, ["Dana"])).toBe(
      "Every day",
    );
  });
});

describe("the form's repeat choice", () => {
  it("reads the month's date or weekday from the first date", () => {
    expect(
      ruleFromChoice(
        { frequency: "monthly", interval: 1, monthBy: "weekday", ends: "never" },
        start,
      ),
    ).toEqual({
      frequency: "monthly",
      interval: 1,
      startsOn: start,
      monthWeek: 2,
      monthWeekday: 2,
    });
    expect(
      ruleFromChoice(
        { frequency: "monthly", interval: 1, monthBy: "date", ends: "after", endCount: 4 },
        start,
      ),
    ).toEqual({ frequency: "monthly", interval: 1, startsOn: start, monthDay: 9, endCount: 4 });
  });

  it("goes back and forth with a saved rule", () => {
    const rule: RepeatRule = {
      frequency: "weekly",
      interval: 1,
      weekdays: [3, 0],
      startsOn: start,
      endsOn: "2027-06-01",
    };
    expect(ruleFromChoice(choiceFromRule(rule), start)).toEqual({ ...rule, weekdays: [0, 3] });
  });

  it("ignores a field that isn't JSON", () => {
    expect(parseRepeatChoice("{oops")).toBeUndefined();
    expect(parseRepeatChoice("")).toBeUndefined();
    expect(parseRepeatChoice('{"frequency":"daily"}')).toEqual({ frequency: "daily" });
  });
});
