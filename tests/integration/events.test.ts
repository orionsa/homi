import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import {
  createEvent,
  createTask,
  deleteEvent,
  getEvent,
  getTask,
  listDeletedEvents,
  listEvents,
  listTasks,
  restoreEvent,
  updateEvent,
  updateTask,
} from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 007, T011: events in the tasks module — the three kinds, participants
// and guests, tasks linked to events, the lists, and delete and restore
// (contracts/tasks-module.md).

const fixtures = new Fixtures();
let adult: TestMember;
let partner: TestMember;
let kid: string;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

/** A day `count` days from today in the house's time zone (Asia/Jerusalem). */
function dayFromToday(count: number): string {
  const today = new Date(`${todayIn("Asia/Jerusalem")}T12:00:00Z`);
  today.setUTCDate(today.getUTCDate() + count);
  return today.toISOString().slice(0, 10);
}

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.houseWithMember("Events house");
  partner = await fixtures.memberWithLogin(adult.houseId, "adult", "Partner");
  kid = await fixtures.kidIn(adult.houseId, "Noam");
});

afterAll(() => fixtures.cleanUp());

describe("events and who takes part (AC-6.1, AC-6.2, AC-6.7)", () => {
  it("007 AC-6.1 an event can be a time slot, all day or a range of days, with its fields", async () => {
    const slot = await as(adult, (tx) =>
      createEvent(tx, {
        kind: "slot",
        title: "  Parents'   meeting ",
        date: "2030-01-15",
        startTime: "18:00",
        endTime: "19:30",
        location: "School hall",
        note: "Bring the forms\nand a pen",
      }),
    );
    expect(await as(partner, (tx) => getEvent(tx, slot))).toMatchObject({
      title: "Parents' meeting",
      kind: "slot",
      // 18:00 in Israel in January (UTC+2).
      startsAt: new Date("2030-01-15T16:00:00Z"),
      endsAt: new Date("2030-01-15T17:30:00Z"),
      startOn: null,
      endOn: null,
      location: "School hall",
      note: "Bring the forms\nand a pen",
    });

    const allDay = await as(adult, (tx) =>
      createEvent(tx, { kind: "all_day", title: "Sports day", date: "2030-03-02" }),
    );
    expect(await as(adult, (tx) => getEvent(tx, allDay))).toMatchObject({
      kind: "all_day",
      startOn: "2030-03-02",
      endOn: null,
      startsAt: null,
      location: null,
      note: null,
    });

    const days = await as(adult, (tx) =>
      createEvent(tx, {
        kind: "days",
        title: "Hotel vacation",
        startOn: "2030-04-03",
        endOn: "2030-04-07",
      }),
    );
    expect(await as(adult, (tx) => getEvent(tx, days))).toMatchObject({
      kind: "days",
      startOn: "2030-04-03",
      endOn: "2030-04-07",
    });

    // Refused: an end before the start, a last day not after the first, no title, a long title.
    await expect(
      as(adult, (tx) =>
        createEvent(tx, {
          kind: "slot",
          title: "Backwards",
          date: "2030-01-15",
          startTime: "18:00",
          endTime: "17:00",
        }),
      ),
    ).rejects.toMatchObject({ code: "bad-times" });
    await expect(
      as(adult, (tx) =>
        createEvent(tx, {
          kind: "days",
          title: "One day",
          startOn: "2030-04-03",
          endOn: "2030-04-03",
        }),
      ),
    ).rejects.toMatchObject({ code: "bad-times" });
    await expect(
      as(adult, (tx) => createEvent(tx, { kind: "all_day", title: "  ", date: "2030-03-02" })),
    ).rejects.toThrow();
    await expect(
      as(adult, (tx) =>
        createEvent(tx, { kind: "all_day", title: "x".repeat(101), date: "2030-03-02" }),
      ),
    ).rejects.toThrow();
  });

  it("007 AC-6.2 participants are members, kids included, and guest names", async () => {
    const id = await as(adult, (tx) =>
      createEvent(tx, {
        kind: "all_day",
        title: "Grandma's birthday",
        date: "2030-05-05",
        participants: [adult.memberId, kid, kid],
        guests: ["Grandma", "Uncle Avi", "Grandma"],
      }),
    );
    const event = await as(partner, (tx) => getEvent(tx, id));
    expect(event.participants).toEqual([
      expect.objectContaining({
        kind: "member",
        person: expect.objectContaining({ id: adult.memberId }),
      }),
      expect.objectContaining({ kind: "member", person: expect.objectContaining({ id: kid }) }),
      { kind: "guest", name: "Grandma" },
      { kind: "guest", name: "Uncle Avi" },
    ]);

    // Editing replaces the list; the old rows are soft-deleted, not removed.
    await as(partner, (tx) =>
      updateEvent(tx, id, {
        kind: "all_day",
        title: "Grandma's birthday",
        date: "2030-05-05",
        participants: [partner.memberId],
        guests: ["Grandma"],
      }),
    );
    expect((await as(adult, (tx) => getEvent(tx, id))).participants).toEqual([
      expect.objectContaining({
        kind: "member",
        person: expect.objectContaining({ id: partner.memberId }),
      }),
      { kind: "guest", name: "Grandma" },
    ]);
    const stored = await fixtures.db
      .selectFrom("tasks.event_participants")
      .select(["deleted_at"])
      .where("event_id", "=", id)
      .execute();
    expect(stored.filter((row) => row.deleted_at !== null)).toHaveLength(4);

    // Someone outside the house can't take part; a guest's name has a limit.
    const outsider = await fixtures.houseWithMember("Not this house");
    await expect(
      as(adult, (tx) =>
        createEvent(tx, {
          kind: "all_day",
          title: "Party",
          date: "2030-05-05",
          participants: [outsider.memberId],
        }),
      ),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      as(adult, (tx) =>
        createEvent(tx, {
          kind: "all_day",
          title: "Party",
          date: "2030-05-05",
          guests: ["x".repeat(61)],
        }),
      ),
    ).rejects.toThrow();
  });

  it("007 AC-6.7 an event has no owner and no status", async () => {
    const id = await as(adult, (tx) =>
      createEvent(tx, { kind: "all_day", title: "Picnic", date: "2030-06-06" }),
    );
    const event = await as(adult, (tx) => getEvent(tx, id));
    for (const field of ["status", "owner", "ownerId", "assignee", "createdBy", "doneAt"]) {
      expect(event).not.toHaveProperty(field);
    }
    // Any adult edits it, not only who added it.
    await as(partner, (tx) =>
      updateEvent(tx, id, { kind: "all_day", title: "Picnic in the park", date: "2030-06-06" }),
    );
    expect((await as(adult, (tx) => getEvent(tx, id))).title).toBe("Picnic in the park");
  });
});

describe("tasks and events (AC-6.3, AC-6.4, AC-6.6)", () => {
  it("007 AC-6.3 a task added from an event is an ordinary task linked to it", async () => {
    const event = await as(adult, (tx) =>
      createEvent(tx, {
        kind: "days",
        title: "Trip north",
        startOn: "2030-07-01",
        endOn: "2030-07-04",
      }),
    );
    const book = await as(adult, (tx) =>
      createTask(tx, { title: "Book the cabin", assigneeId: adult.memberId, eventId: event }),
    );
    const pack = await as(adult, (tx) => createTask(tx, { title: "Pack the car", eventId: event }));

    const shown = await as(partner, (tx) => getEvent(tx, event));
    expect(ids(shown.tasks)).toEqual([book, pack]);
    expect(shown.tasks[0]).toMatchObject({ status: "accepted", assignee: { id: adult.memberId } });
    expect(shown.tasks[1]).toMatchObject({ status: "open", assignee: null });

    // In Tasks, as ordinary tasks, with the event's name.
    const open = await as(partner, (tx) => listTasks(tx, "open"));
    expect(open.find((task) => task.id === pack)?.event).toEqual({
      id: event,
      title: "Trip north",
    });
    expect((await as(adult, (tx) => getTask(tx, book))).event).toEqual({
      id: event,
      title: "Trip north",
    });

    // Not to an event of another house.
    const other = await fixtures.houseWithMember("Other events house");
    const theirs = await as(other, (tx) =>
      createEvent(tx, { kind: "all_day", title: "Theirs", date: "2030-07-01" }),
    );
    await expect(
      as(adult, (tx) => createTask(tx, { title: "Sneaky", eventId: theirs })),
    ).rejects.toMatchObject({ code: "not-found" });
  });

  it("007 AC-6.4 linking and unlinking a task changes nothing else on it", async () => {
    const event = await as(adult, (tx) =>
      createEvent(tx, { kind: "all_day", title: "Move day", date: "2030-08-08" }),
    );
    const task = await as(adult, (tx) =>
      createTask(tx, {
        title: "Order boxes",
        dueOn: "2030-08-01",
        assigneeId: partner.memberId,
        forWhom: [kid],
        description: "Twenty",
      }),
    );
    const before = await as(adult, (tx) => getTask(tx, task));

    await as(adult, (tx) => updateTask(tx, task, { eventId: event }));
    const linked = await as(adult, (tx) => getTask(tx, task));
    expect(linked.event).toEqual({ id: event, title: "Move day" });
    expect(ids((await as(adult, (tx) => getEvent(tx, event))).tasks)).toEqual([task]);
    expect({ ...linked, event: null }).toEqual(before);

    // Removing it from an event it has since left is refused, and changes nothing.
    const other = await as(adult, (tx) =>
      createEvent(tx, { kind: "all_day", title: "Other day", date: "2030-08-09" }),
    );
    await expect(
      as(partner, (tx) => updateTask(tx, task, { eventId: null, seenEventId: other })),
    ).rejects.toMatchObject({ code: "changed" });
    expect((await as(adult, (tx) => getTask(tx, task))).event?.id).toBe(event);

    await as(partner, (tx) => updateTask(tx, task, { eventId: null, seenEventId: event }));
    const unlinked = await as(adult, (tx) => getTask(tx, task));
    expect(unlinked).toEqual(before);
    expect((await as(adult, (tx) => getEvent(tx, event))).tasks).toEqual([]);
  });

  it("007 AC-6.6 a deleted event's tasks stay without its name and get it back on restore", async () => {
    const event = await as(adult, (tx) =>
      createEvent(tx, { kind: "all_day", title: "Garage sale", date: "2030-09-09" }),
    );
    const task = await as(adult, (tx) =>
      createTask(tx, { title: "Price the toys", eventId: event }),
    );

    await as(partner, (tx) => deleteEvent(tx, event));
    await expect(as(adult, (tx) => getEvent(tx, event))).rejects.toMatchObject({
      code: "not-found",
    });
    expect(ids(await as(adult, (tx) => listEvents(tx)))).not.toContain(event);
    expect(ids(await as(adult, (tx) => listDeletedEvents(tx)))).toContain(event);
    const kept = await as(adult, (tx) => getTask(tx, task));
    expect(kept.event).toBeNull();
    expect(ids(await as(adult, (tx) => listTasks(tx, "open")))).toContain(task);
    // A deleted event can't take new tasks.
    await expect(
      as(adult, (tx) => createTask(tx, { title: "Too late", eventId: event })),
    ).rejects.toMatchObject({ code: "not-found" });

    await as(adult, (tx) => restoreEvent(tx, event));
    expect((await as(adult, (tx) => getTask(tx, task))).event).toEqual({
      id: event,
      title: "Garage sale",
    });
    expect(ids(await as(adult, (tx) => listDeletedEvents(tx)))).not.toContain(event);
    await expect(as(adult, (tx) => restoreEvent(tx, event))).rejects.toMatchObject({
      code: "not-found",
    });
  });
});

describe("the lists (AC-6.5)", () => {
  it("007 AC-6.5 upcoming events soonest first, past newest first", async () => {
    const house = await fixtures.houseWithMember("Event lists house");
    const add = (input: Record<string, unknown>) => as(house, (tx) => createEvent(tx, input));
    const later = await add({ kind: "all_day", title: "Later", date: dayFromToday(10) });
    const soon = await add({
      kind: "slot",
      title: "Soon",
      date: dayFromToday(2),
      startTime: "09:00",
    });
    const today = await add({ kind: "all_day", title: "Today", date: dayFromToday(0) });
    // Started last week, ends today: still upcoming.
    const ending = await add({
      kind: "days",
      title: "Ending today",
      startOn: dayFromToday(-7),
      endOn: dayFromToday(0),
    });
    const yesterday = await add({ kind: "all_day", title: "Yesterday", date: dayFromToday(-1) });
    const lastMonth = await add({
      kind: "slot",
      title: "Last month",
      date: dayFromToday(-30),
      startTime: "20:00",
    });

    expect(ids(await as(house, (tx) => listEvents(tx)))).toEqual([ending, today, soon, later]);
    expect(ids(await as(house, (tx) => listEvents(tx, { past: true })))).toEqual([
      yesterday,
      lastMonth,
    ]);
  });
});
