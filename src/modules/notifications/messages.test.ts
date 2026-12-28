import { describe, expect, it } from "vitest";

import { NOTIFICATION_ACTIONS, NOTIFICATION_TYPES, type NotificationType } from "./rules/catalog";
import { actionButtons, PARAMS_SCHEMAS, writeNotification, type WritingContext } from "./messages";

const ANNA = "11111111-1111-4111-8111-111111111111";
const BEN = "22222222-2222-4222-8222-222222222222";
const GONE = "33333333-3333-4333-8333-333333333333";

const people = new Map([
  [ANNA, { name: "Anna", former: false }],
  [BEN, { name: "בן", former: true }],
]);
const jerusalem = (language: "he" | "en"): WritingContext => ({
  language,
  timeZone: "Asia/Jerusalem",
  people,
});

/** Direction isolation marks, taken out so the words can be compared. */
const plain = (text: string) => text.replace(/[⁨⁩]/g, "");

// One example of each type's values.
const EXAMPLES: Record<NotificationType, unknown> = {
  task_asked: { title: "Take out the bins" },
  task_answered: { title: "Take out the bins", answer: "declined", reason: "Away" },
  task_reminder: { title: "Dentist", at: "2027-03-02T06:30:00Z" },
  task_unassigned_soon: { title: "Water the plants", on: "2027-03-05" },
  task_comment: { title: "Dentist", comment: "Moved to Thursday" },
  event_reminder: { title: "Dinner", at: "2027-07-01T16:00:00Z" },
  going_shopping: { list: null, main: true, madeOn: "2027-03-02" },
  bill_waiting: { bill: "Electricity", amountAgorot: 125000 },
  budget_alert: {
    threshold: 80,
    category: { key: "food_out" },
    percent: 82,
    spent: 65600,
    budget: 80000,
  },
  renewal_coming_up: { name: "Passport", kind: "renew", expiresOn: "2028-08-14", owner: "Noam" },
  sheets_export_failed: {},
  calendar_sync_stopped: {},
  test: {},
  summary: { count: 4 },
};

describe("what a notification says", () => {
  it("008 AC-3.10 a notification is written in the recipient's language with the house's date and time format", () => {
    for (const type of NOTIFICATION_TYPES) {
      for (const language of ["he", "en"] as const) {
        const written = writeNotification(
          { type, actorMemberId: ANNA, params: EXAMPLES[type] },
          jerusalem(language),
        );
        expect(written.title.length, `${type} ${language} title`).toBeGreaterThan(0);
        expect(written.body.length, `${type} ${language} body`).toBeGreaterThan(0);
        // No raw message key or unfilled value is ever shown.
        expect(written.title + written.body).not.toMatch(/[{}]|notifications\./);
      }
    }

    // The house's clock and the app's format: 06:30 UTC in March is 08:30 in Jerusalem.
    const reminder = {
      type: "task_reminder" as const,
      actorMemberId: null,
      params: EXAMPLES.task_reminder,
    };
    expect(plain(writeNotification(reminder, jerusalem("en")).title)).toBe(
      "Reminder: 02/03/2027 at 08:30",
    );
    expect(plain(writeNotification(reminder, jerusalem("he")).title)).toBe(
      "תזכורת: 02/03/2027 בשעה 08:30",
    );
    // Summer time: 16:00 UTC in July is 19:00 in Jerusalem.
    const dinner = {
      type: "event_reminder" as const,
      actorMemberId: null,
      params: EXAMPLES.event_reminder,
    };
    expect(plain(writeNotification(dinner, jerusalem("en")).title)).toBe(
      "Reminder: 01/07/2027 at 19:00",
    );
    // A date without a time.
    const soon = {
      type: "task_unassigned_soon" as const,
      actorMemberId: null,
      params: EXAMPLES.task_unassigned_soon,
    };
    expect(plain(writeNotification(soon, jerusalem("en")).body)).toBe(
      "Water the plants (due 05/03/2027)",
    );

    // Money in the app's format, in both languages.
    const bill = {
      type: "bill_waiting" as const,
      actorMemberId: null,
      params: EXAMPLES.bill_waiting,
    };
    expect(plain(writeNotification(bill, jerusalem("en")).body)).toBe(
      "Electricity: ₪1,250.00 to pay",
    );
    expect(plain(writeNotification(bill, jerusalem("he")).body)).toContain("₪1,250.00");

    // The same notification in each language.
    const asked = { type: "task_asked" as const, actorMemberId: ANNA, params: EXAMPLES.task_asked };
    expect(plain(writeNotification(asked, jerusalem("en")).title)).toBe("Anna asked you to take");
    expect(writeNotification(asked, jerusalem("he")).title).not.toBe(
      writeNotification(asked, jerusalem("en")).title,
    );

    // The main shopping list is named in the person's language.
    const shopping = {
      type: "going_shopping" as const,
      actorMemberId: ANNA,
      params: EXAMPLES.going_shopping,
    };
    expect(plain(writeNotification(shopping, jerusalem("en")).body)).toBe("Supermarket");
    const quick = { ...shopping, params: { list: null, main: false, madeOn: "2027-03-02" } };
    expect(plain(writeNotification(quick, jerusalem("en")).body)).toBe("Quick list · 02/03/2027");
  });

  it("names a former member as former and a deleted member as deleted", () => {
    const asked = (actorMemberId: string) => ({
      type: "task_asked" as const,
      actorMemberId,
      params: EXAMPLES.task_asked,
    });
    expect(plain(writeNotification(asked(BEN), jerusalem("en")).title)).toBe(
      "בן (former member) asked you to take",
    );
    expect(plain(writeNotification(asked(GONE), jerusalem("en")).title)).toBe(
      "Deleted member asked you to take",
    );
  });

  it("isolates what people typed, so mixed Hebrew and English keep their order", () => {
    const written = writeNotification(
      { type: "task_asked", actorMemberId: ANNA, params: { title: "לקנות milk" } },
      jerusalem("he"),
    );
    expect(written.body).toBe("⁨לקנות milk⁩");
  });

  it("says why a task was declined when a reason was given", () => {
    const answered = (params: unknown) =>
      plain(
        writeNotification({ type: "task_answered", actorMemberId: ANNA, params }, jerusalem("en"))
          .body,
      );
    expect(answered(EXAMPLES.task_answered)).toBe("Take out the bins. Reason: Away");
    expect(answered({ title: "Take out the bins", answer: "accepted" })).toBe("Take out the bins");
  });

  it("refuses values that don't fit the type", () => {
    expect(() =>
      writeNotification({ type: "task_asked", actorMemberId: ANNA, params: {} }, jerusalem("en")),
    ).toThrow();
    expect(PARAMS_SCHEMAS.summary.safeParse({ count: 0 }).success).toBe(false);
    expect(
      PARAMS_SCHEMAS.task_comment.safeParse({ title: "x", comment: "a".repeat(101) }).success,
    ).toBe(false);
  });
});

describe("a budget alert (spec 009, research R4)", () => {
  const alert = (params: Record<string, unknown>) => ({
    type: "budget_alert" as const,
    actorMemberId: null,
    params: { category: { key: "food_out" }, ...params },
  });
  const write = (params: Record<string, unknown>, language: "he" | "en") => {
    const written = writeNotification(alert(params), jerusalem(language));
    return { title: plain(written.title), body: plain(written.body) };
  };
  const at82 = { threshold: 80, percent: 82, spent: 65600, budget: 80000 };
  const at100 = { threshold: 100, percent: 100, spent: 80000, budget: 80000 };
  const over = { threshold: 100, percent: 101, spent: 81000, budget: 80000 };

  it("says 80%, exactly 100% and over budget in English", () => {
    expect(write(at82, "en")).toEqual({
      title: "Budget alert",
      body: "Food out is at 82% of its ₪800.00 budget",
    });
    expect(write(at100, "en").body).toBe("Food out has reached its ₪800.00 budget");
    expect(write(over, "en").body).toBe("Food out is over budget: ₪810.00 of ₪800.00");
  });

  it("says 80%, exactly 100% and over budget in Hebrew", () => {
    expect(write(at82, "he")).toEqual({
      title: "התראת תקציב",
      body: "אוכל בחוץ: נוצלו 82% מהתקציב של ₪800.00",
    });
    expect(write(at100, "he").body).toBe("אוכל בחוץ: התקציב של ₪800.00 נוצל במלואו");
    expect(write(over, "he").body).toBe("אוכל בחוץ: חריגה מהתקציב, ₪810.00 מתוך ₪800.00");
  });

  it("names a default category in the reader's language and the house's own as typed", () => {
    expect(write({ ...at82, category: { key: "supermarket" } }, "en").body).toMatch(
      /^Supermarket and pharmacy is at/,
    );
    expect(write({ ...at82, category: { name: "Pets" } }, "en").body).toMatch(/^Pets is at/);
    expect(write({ ...at82, category: { name: "Pets" } }, "he").body).toMatch(/^Pets: /);
  });

  it("009 AC-8.4 a budget alert's text holds only the category, the percentage and the amounts", () => {
    for (const language of ["he", "en"] as const) {
      for (const params of [at82, at100, over]) {
        const { title, body } = write({ ...params, category: { name: "Pets" } }, language);
        // Take out the category, the percentage and the amounts: only fixed words are left.
        const rest = `${title} ${body}`
          .replace("Pets", "")
          .replace(`${params.percent}%`, "")
          .replace(/₪[\d,]+\.\d\d/g, "");
        expect(rest, `${language} ${params.threshold}`).not.toMatch(/[\d₪]/);
      }
    }
    // Nothing else can be stored with it: who, what for or where are not values.
    expect(
      PARAMS_SCHEMAS.budget_alert.safeParse({ ...at82, category: { name: "Pets" }, note: "x" })
        .data,
    ).not.toHaveProperty("note");
    expect(
      PARAMS_SCHEMAS.budget_alert.safeParse({ ...at82, threshold: 90, category: { name: "Pets" } })
        .success,
    ).toBe(false);
    expect(
      PARAMS_SCHEMAS.budget_alert.safeParse({ ...at82, category: { key: "not_a_category" } })
        .success,
    ).toBe(false);
  });
});

describe("Renewal coming up (spec 010)", () => {
  const renewal = (params: Record<string, unknown>) => ({
    type: "renewal_coming_up" as const,
    actorMemberId: null,
    params,
  });
  const write = (params: Record<string, unknown>, language: "he" | "en") => {
    const written = writeNotification(renewal(params), jerusalem(language));
    return { title: plain(written.title), body: plain(written.body) };
  };
  const passport = { name: "Passport", kind: "renew", expiresOn: "2028-08-14", owner: "Noam" };

  it("010 AC-8.3 a renewal notification carries only the title with its words, the owner and the expiry date", () => {
    expect(write(passport, "en")).toEqual({
      title: "Renewal coming up",
      body: "Renew: Passport (Noam), expires 14/08/2028",
    });
    expect(write(passport, "he")).toEqual({
      title: "חידוש מתקרב",
      body: "חידוש: Passport (Noam), בתוקף עד 14/08/2028",
    });
    expect(
      write({ name: "Mazda 3", kind: "car_test", expiresOn: "2027-11-30", owner: null }, "en").body,
    ).toBe("Car test: Mazda 3, expires 30/11/2027");
    expect(
      write({ name: "Fridge", kind: "warranty", expiresOn: "2027-05-01", owner: null }, "en").body,
    ).toBe("Warranty ends: Fridge, on 01/05/2027");
    // Only these values are kept: never the notes or the file.
    const parsed = PARAMS_SCHEMAS.renewal_coming_up.safeParse({
      ...passport,
      notes: "Number 1234",
      file: "x.pdf",
    });
    expect(parsed.data).toEqual(passport);
    expect(PARAMS_SCHEMAS.renewal_coming_up.safeParse({ ...passport, kind: "other" }).success).toBe(
      false,
    );
  });
});

describe("Google Sheets export (spec 011)", () => {
  it("011 AC-4.1 it says the spreadsheet couldn't be updated, and nothing about the money", () => {
    const write = (language: "he" | "en") =>
      writeNotification(
        { type: "sheets_export_failed", actorMemberId: null, params: {} },
        jerusalem(language),
      );
    expect(write("en")).toEqual({
      title: "Your Homi spreadsheet couldn't be updated",
      body: "Open to see why, and what you can do.",
    });
    expect(write("he").title).toBe("לא הצלחנו לעדכן את הגיליון שלך מהומי");
    // Nothing else is kept with it: not the account, the file or an amount.
    expect(PARAMS_SCHEMAS.sheets_export_failed.parse({ email: "x@example.com" })).toEqual({});
  });
});

describe("Google Calendar (spec 013)", () => {
  it("013 AC-5.1 it says the calendar stopped updating, and nothing about what's in it", () => {
    const write = (language: "he" | "en") =>
      writeNotification(
        { type: "calendar_sync_stopped", actorMemberId: null, params: {} },
        jerusalem(language),
      );
    expect(write("en")).toEqual({
      title: "Your Google Calendar stopped updating",
      body: "Open to see why, and what you can do.",
    });
    expect(write("he").title).toBe("ה־Google Calendar שלך הפסיק להתעדכן");
    expect(PARAMS_SCHEMAS.calendar_sync_stopped.parse({ email: "x@example.com" })).toEqual({});
  });
});

describe("a notification's buttons", () => {
  it("are titled in the person's language", () => {
    expect(actionButtons(["accept", "decline"], "en")).toEqual([
      { action: "accept", title: "Accept" },
      { action: "decline", title: "Decline" },
    ]);
    for (const language of ["he", "en"] as const) {
      for (const { title } of actionButtons(NOTIFICATION_ACTIONS, language)) {
        expect(title).not.toMatch(/notifications\./);
      }
    }
  });
});
