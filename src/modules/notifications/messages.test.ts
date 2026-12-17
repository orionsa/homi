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
