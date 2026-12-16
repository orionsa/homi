import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import {
  cancelTask,
  createEvent,
  createTask,
  deleteEvent,
  deleteTask,
  getCalendar,
  markDone,
  addDays,
  type CalendarThing,
} from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 007, T013: what the calendar shows for a range of days, in the
// house's time zone (Asia/Jerusalem): tasks not cancelled, with their
// assignee's colour or neutral and "Open", done ones to be faded, and events.

const fixtures = new Fixtures();
let adult: TestMember;
let partner: TestMember;
let otherHouse: TestMember;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

/** The week of Sunday 6 January 2030 to Saturday 12 January 2030. */
const FROM = "2030-01-06";
const TO = "2030-01-12";

const calendar = (member: TestMember, from = FROM, to = TO) =>
  as(member, (tx) => getCalendar(tx, from, to));
const byId = (things: CalendarThing[], id: string) => things.find((thing) => thing.id === id);

beforeAll(async () => {
  requireSupabaseApi();
  // The house's adult has colour 1, the partner colour 2 (fixtures).
  adult = await fixtures.houseWithMember("Calendar house");
  partner = await fixtures.memberWithLogin(adult.houseId, "adult", "Partner");
  otherHouse = await fixtures.houseWithMember("Another house");
});

afterAll(() => fixtures.cleanUp());

describe("appointments on the calendar (AC-5.2)", () => {
  it("007 AC-5.2 appointments carry their assignee's colour, open ones neutral, done ones faded", async () => {
    const mine = await as(adult, (tx) =>
      createTask(tx, {
        type: "appointment",
        title: "Dentist",
        date: "2030-01-08",
        startTime: "16:00",
        endTime: "16:30",
        assigneeId: adult.memberId,
      }),
    );
    const open = await as(adult, (tx) =>
      createTask(tx, {
        type: "appointment",
        title: "Parents' meeting",
        date: "2030-01-09",
        startTime: "19:00",
      }),
    );
    const done = await as(partner, (tx) =>
      createTask(tx, {
        type: "appointment",
        title: "Plumber",
        date: "2030-01-07",
        startTime: "08:00",
        endTime: "09:00",
        assigneeId: partner.memberId,
      }),
    );
    await as(partner, (tx) => markDone(tx, done, { seenStatus: "accepted" }));
    const cancelled = await as(adult, (tx) =>
      createTask(tx, {
        type: "appointment",
        title: "Called off",
        date: "2030-01-08",
        startTime: "10:00",
      }),
    );
    await as(adult, (tx) => cancelTask(tx, cancelled, { seenStatus: "open" }));
    // Late at night on the last day is still in the week; just after midnight on the first is too.
    const late = await as(adult, (tx) =>
      createTask(tx, {
        type: "appointment",
        title: "Night flight",
        date: "2030-01-12",
        startTime: "23:30",
      }),
    );
    const early = await as(adult, (tx) =>
      createTask(tx, {
        type: "appointment",
        title: "Early train",
        date: "2030-01-06",
        startTime: "00:15",
      }),
    );
    const nextWeek = await as(adult, (tx) =>
      createTask(tx, {
        type: "appointment",
        title: "Next week",
        date: "2030-01-13",
        startTime: "00:00",
      }),
    );

    const things = await calendar(partner);
    expect(byId(things, mine)).toEqual({
      id: mine,
      source: "task",
      kind: "timed",
      title: "Dentist",
      startDay: "2030-01-08",
      startTime: "16:00",
      endTime: "16:30",
      color: 1,
      open: false,
      done: false,
      opensId: mine,
      repeating: false,
    });
    expect(byId(things, open)).toMatchObject({
      kind: "timed",
      startDay: "2030-01-09",
      startTime: "19:00",
      color: null,
      open: true,
      done: false,
    });
    expect(byId(things, open)).not.toHaveProperty("endTime");
    expect(byId(things, done)).toMatchObject({ color: 2, open: false, done: true });
    expect(byId(things, cancelled)).toBeUndefined();
    expect(byId(things, late)).toMatchObject({ startDay: "2030-01-12", startTime: "23:30" });
    expect(byId(things, early)).toMatchObject({ startDay: "2030-01-06", startTime: "00:15" });
    expect(byId(things, nextWeek)).toBeUndefined();

    // Another house sees none of it.
    expect(await calendar(otherHouse)).toEqual([]);
  });
});

describe("to-dos on the calendar (AC-5.3)", () => {
  it("007 AC-5.3 to-dos with a due date are on their day, cancelled ones are not", async () => {
    const due = await as(adult, (tx) =>
      createTask(tx, { title: "Fix the sink", dueOn: "2030-01-10" }),
    );
    const cancelled = await as(adult, (tx) =>
      createTask(tx, { title: "Not needed", dueOn: "2030-01-10" }),
    );
    await as(adult, (tx) => cancelTask(tx, cancelled, { seenStatus: "open" }));
    const deleted = await as(adult, (tx) =>
      createTask(tx, { title: "Removed", dueOn: "2030-01-10" }),
    );
    await as(adult, (tx) => deleteTask(tx, deleted));
    const undated = await as(adult, (tx) => createTask(tx, { title: "Some day" }));
    const before = await as(adult, (tx) =>
      createTask(tx, { title: "Earlier", dueOn: "2030-01-05" }),
    );

    const things = await calendar(adult);
    expect(byId(things, due)).toEqual({
      id: due,
      source: "task",
      kind: "todo",
      title: "Fix the sink",
      startDay: "2030-01-10",
      color: null,
      open: true,
      done: false,
      opensId: due,
      repeating: false,
    });
    for (const id of [cancelled, deleted, undated, before])
      expect(byId(things, id)).toBeUndefined();
  });
});

describe("events on the calendar (AC-5.4)", () => {
  it("007 AC-5.4 a timed event is at its time, all-day and multi-day events are bars over the days they touch", async () => {
    const slot = await as(adult, (tx) =>
      createEvent(tx, {
        kind: "slot",
        title: "School play",
        date: "2030-01-09",
        startTime: "17:00",
        endTime: "18:30",
      }),
    );
    const allDay = await as(adult, (tx) =>
      createEvent(tx, { kind: "all_day", title: "Sports day", date: "2030-01-11" }),
    );
    // Starts the week before and ends inside this one.
    const vacation = await as(adult, (tx) =>
      createEvent(tx, {
        kind: "days",
        title: "Vacation",
        startOn: "2030-01-03",
        endOn: "2030-01-07",
      }),
    );
    const after = await as(adult, (tx) =>
      createEvent(tx, { kind: "days", title: "Later", startOn: "2030-01-13", endOn: "2030-01-15" }),
    );
    const deleted = await as(adult, (tx) =>
      createEvent(tx, { kind: "all_day", title: "Removed", date: "2030-01-08" }),
    );
    await as(adult, (tx) => deleteEvent(tx, deleted));

    const things = await calendar(adult);
    expect(byId(things, slot)).toEqual({
      id: slot,
      source: "event",
      kind: "timed",
      title: "School play",
      startDay: "2030-01-09",
      startTime: "17:00",
      endTime: "18:30",
      color: null,
      open: false,
      done: false,
      opensId: slot,
      repeating: false,
    });
    expect(byId(things, allDay)).toMatchObject({
      kind: "bar",
      startDay: "2030-01-11",
      endDay: "2030-01-11",
    });
    expect(byId(things, vacation)).toMatchObject({
      kind: "bar",
      startDay: "2030-01-03",
      endDay: "2030-01-07",
    });
    expect(byId(things, after)).toBeUndefined();
    expect(byId(things, deleted)).toBeUndefined();
  });
});

describe("the range", () => {
  it("007 AC-5.1 the range is real days, in order, at most six weeks", async () => {
    await expect(calendar(adult, "2030-01-12", "2030-01-06")).rejects.toThrow();
    await expect(calendar(adult, "2030-02-30", "2030-03-01")).rejects.toThrow();
    await expect(calendar(adult, "2030-01-01", "2030-02-12")).rejects.toThrow();
    // Six weeks, a month's whole grid, is fine.
    await expect(calendar(adult, "2030-01-01", "2030-02-11")).resolves.toBeInstanceOf(Array);
  });
});

describe("repeating tasks on the calendar (AC-9.2)", () => {
  it("007 AC-9.2 the calendar shows repeating dates beyond 60 days, faded", async () => {
    const today = todayIn("Asia/Jerusalem");
    const first = await as(adult, (tx) =>
      createTask(tx, {
        title: "Take out the trash",
        rotation: [adult.memberId, partner.memberId],
        repeat: { frequency: "daily", startsOn: today },
      }),
    );
    // Days 55 to 70 from today: real occurrences up to day 60, worked-out dates after.
    const things = (await calendar(adult, addDays(today, 55), addDays(today, 70))).filter(
      (thing) => thing.title === "Take out the trash",
    );
    expect(things.map((thing) => thing.startDay)).toEqual(
      Array.from({ length: 16 }, (_, index) => addDays(today, 55 + index)),
    );
    const real = things.filter((thing) => !thing.repeating);
    const later = things.filter((thing) => thing.repeating);
    expect(real.map((thing) => thing.startDay)).toEqual(
      Array.from({ length: 6 }, (_, index) => addDays(today, 55 + index)),
    );
    expect(real.every((thing) => thing.opensId === thing.id)).toBe(true);
    // Later ones open the series' next occurrence (today's), in the colour of whose turn it is.
    expect(later.every((thing) => thing.opensId === first)).toBe(true);
    expect(later.map((thing) => thing.color)).toEqual(
      later.map((_, index) => ((61 + index) % 2 === 0 ? 1 : 2)),
    );

    // Three months ahead, still there.
    const farther = (await calendar(adult, addDays(today, 90), addDays(today, 96))).filter(
      (thing) => thing.title === "Take out the trash",
    );
    expect(farther).toHaveLength(7);
    expect(farther.every((thing) => thing.repeating)).toBe(true);
    // Another house sees none of it.
    expect(
      (await calendar(otherHouse, addDays(today, 90), addDays(today, 96))).filter(
        (thing) => thing.title === "Take out the trash",
      ),
    ).toEqual([]);
  });
});
