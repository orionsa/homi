import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import { createTask, getTask, localDayAndTime, updateTask } from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 007, T009: appointments — a date and times on the house's clocks
// (Asia/Jerusalem by default), a place, and changing a task's type.

const fixtures = new Fixtures();
let adult: TestMember;
let kid: string;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

const ZONE = "Asia/Jerusalem";
const shown = (moment: Date | null) => (moment ? localDayAndTime(moment, ZONE) : null);

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.houseWithMember("Appointments house");
  kid = await fixtures.kidIn(adult.houseId, "Noam");
});

afterAll(() => fixtures.cleanUp());

describe("appointments (AC-3.1)", () => {
  it("007 AC-3.1 an appointment needs a start, and its end is after it on the same day", async () => {
    const id = await as(adult, (tx) =>
      createTask(tx, {
        type: "appointment",
        title: "Dentist",
        date: "2027-01-12",
        startTime: "16:00",
        endTime: "16:30",
        location: " Herzl 1   clinic ",
        forWhom: [kid],
      }),
    );
    const task = await as(adult, (tx) => getTask(tx, id));
    expect(task).toMatchObject({ type: "appointment", location: "Herzl 1 clinic", dueOn: null });
    // Kept in UTC: 16:00 in Israel in winter is 14:00 UTC.
    expect(task.startsAt?.toISOString()).toBe("2027-01-12T14:00:00.000Z");
    expect(shown(task.endsAt)).toEqual({ day: "2027-01-12", time: "16:30" });
    expect(task.forWhom.map((person) => person.id)).toEqual([kid]);

    // With no end time, and no place.
    const short = await as(adult, (tx) =>
      createTask(tx, {
        type: "appointment",
        title: "Call",
        date: "2027-07-01",
        startTime: "09:00",
      }),
    );
    expect((await as(adult, (tx) => getTask(tx, short))).endsAt).toBeNull();

    // A start is needed; the end comes after it; a place is at most 200 characters.
    await expect(
      as(adult, (tx) =>
        createTask(tx, { type: "appointment", title: "No time", date: "2027-01-12" }),
      ),
    ).rejects.toThrow();
    for (const endTime of ["15:59", "16:00"]) {
      await expect(
        as(adult, (tx) =>
          createTask(tx, {
            type: "appointment",
            title: "Backwards",
            date: "2027-01-12",
            startTime: "16:00",
            endTime,
          }),
        ),
      ).rejects.toMatchObject({ code: "bad-times" });
    }
    await expect(
      as(adult, (tx) =>
        createTask(tx, {
          type: "appointment",
          title: "Far",
          date: "2027-01-12",
          startTime: "16:00",
          location: "x".repeat(201),
        }),
      ),
    ).rejects.toThrow();
    // A to-do has no time or place.
    const todo = await as(adult, (tx) =>
      createTask(tx, { title: "Plain", startTime: "10:00", location: "Here" } as never),
    );
    expect(await as(adult, (tx) => getTask(tx, todo))).toMatchObject({
      type: "todo",
      startsAt: null,
      location: null,
    });
  });

  it("moving an appointment's end before its start is refused", async () => {
    const id = await as(adult, (tx) =>
      createTask(tx, {
        type: "appointment",
        title: "Haircut",
        date: "2027-02-01",
        startTime: "10:00",
        endTime: "10:30",
      }),
    );
    await expect(
      as(adult, (tx) => updateTask(tx, id, { startTime: "11:00" })),
    ).rejects.toMatchObject({ code: "bad-times" });
    await as(adult, (tx) => updateTask(tx, id, { startTime: "11:00", endTime: "11:45" }));
    const task = await as(adult, (tx) => getTask(tx, id));
    expect(shown(task.startsAt)).toEqual({ day: "2027-02-01", time: "11:00" });
    expect(shown(task.endsAt)).toEqual({ day: "2027-02-01", time: "11:45" });
  });
});

describe("changing the type (AC-3.3)", () => {
  it("007 AC-3.3 changing the type moves the date and drops time and place only when confirmed", async () => {
    // A to-do becomes an appointment: its due date is the date, and a start time is needed.
    const todo = await as(adult, (tx) => createTask(tx, { title: "Vet", dueOn: "2027-03-26" }));
    await expect(
      as(adult, (tx) => updateTask(tx, todo, { type: "appointment" })),
    ).rejects.toMatchObject({ code: "invalid" });
    await as(adult, (tx) =>
      updateTask(tx, todo, { type: "appointment", startTime: "16:00", location: "Clinic" }),
    );
    let task = await as(adult, (tx) => getTask(tx, todo));
    expect(task).toMatchObject({ type: "appointment", dueOn: null, location: "Clinic" });
    // 26 March 2027 is the day summer time starts: 16:00 is 13:00 UTC.
    expect(task.startsAt?.toISOString()).toBe("2027-03-26T13:00:00.000Z");

    // Back to a to-do: refused until the person confirms dropping the time and place.
    await expect(as(adult, (tx) => updateTask(tx, todo, { type: "todo" }))).rejects.toMatchObject({
      code: "type-change-needs-confirm",
    });
    expect((await as(adult, (tx) => getTask(tx, todo))).type).toBe("appointment");
    await as(adult, (tx) => updateTask(tx, todo, { type: "todo", confirmDrop: true }));
    task = await as(adult, (tx) => getTask(tx, todo));
    expect(task).toMatchObject({
      type: "todo",
      dueOn: "2027-03-26",
      startsAt: null,
      endsAt: null,
      location: null,
    });
  });
});
