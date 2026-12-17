import { readFileSync } from "node:fs";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withSystemTransaction, withUserTransaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import { zonedMoment } from "@/lib/zoned-time";
import {
  addDays,
  createEvent,
  createTask,
  deleteEvent,
  getHouseDefaults,
  markDone,
  sendDueReminders,
  setHouseDefaults,
  updateEvent,
  updateTask,
} from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 008, T013 and T014: reminders on tasks and events, the house's
// defaults, and sending them (AC-4.1 – AC-4.8; research R9). The job runs
// over every house; test files run one at a time, so it sees only what's
// due at the time each test gives it.

const fixtures = new Fixtures();
let anna: TestMember;
const ZONE = "Asia/Jerusalem";

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

const today = () => todayIn(ZONE);
const at = (day: string, time: string) => zonedMoment(day, time, ZONE);

type ReminderRow = { reminder: string; remind_at: Date | null; reminded_for: Date | null };

async function reminderOf(table: "tasks" | "events", id: string): Promise<ReminderRow> {
  const { rows } = await sql<ReminderRow>`
    select reminder, remind_at, reminded_for from ${sql.table(`tasks.${table}`)}
    where id = ${id}`.execute(fixtures.db);
  return rows[0]!;
}

beforeAll(async () => {
  requireSupabaseApi();
  anna = await fixtures.houseWithMember("Reminders house");
});

afterAll(() => fixtures.cleanUp());

describe("reminders on tasks and events", () => {
  it("008 AC-4.1 a new task starts at 1 day before, 09:00 for a date and the same time for an appointment", async () => {
    const soon = addDays(today(), 5);
    const todo = await as(anna, (tx) =>
      createTask(tx, { title: "Renew the passport", dueOn: soon }),
    );
    expect(await reminderOf("tasks", todo)).toEqual({
      reminder: "day_before",
      remind_at: at(addDays(soon, -1), "09:00"),
      reminded_for: null,
    });
    const appointment = await as(anna, (tx) =>
      createTask(tx, {
        type: "appointment",
        title: "Dentist",
        date: soon,
        startTime: "16:30",
        reminder: "hour_before",
      }),
    );
    expect(await reminderOf("tasks", appointment)).toMatchObject({
      reminder: "hour_before",
      remind_at: at(soon, "15:30"),
    });
    // No due date, no reminder.
    const undated = await as(anna, (tx) => createTask(tx, { title: "Someday" }));
    expect((await reminderOf("tasks", undated)).remind_at).toBeNull();
  });

  it("008 AC-4.7 the reminder follows a new date, and a time already passed is handled", async () => {
    const id = await as(anna, (tx) =>
      createTask(tx, { title: "Book the hall", dueOn: addDays(today(), 3) }),
    );
    const later = addDays(today(), 10);
    await as(anna, (tx) => updateTask(tx, id, { dueOn: later, reminder: "week_before" }));
    expect(await reminderOf("tasks", id)).toEqual({
      reminder: "week_before",
      remind_at: at(addDays(later, -7), "09:00"),
      reminded_for: null,
    });
    // Moved to yesterday: its reminder time has passed, so it's never sent.
    await as(anna, (tx) =>
      updateTask(tx, id, { dueOn: addDays(today(), -1), reminder: "at_time" }),
    );
    const moved = await reminderOf("tasks", id);
    expect(moved.remind_at).toEqual(at(addDays(today(), -1), "09:00"));
    expect(moved.reminded_for).toEqual(moved.remind_at);
  });

  it("008 AC-4.3 an event starts at the day before, and a time slot can be reminded an hour before", async () => {
    const day = addDays(today(), 4);
    const allDay = await as(anna, (tx) =>
      createEvent(tx, { kind: "all_day", title: "Grandma's birthday", date: day }),
    );
    expect(await reminderOf("events", allDay)).toMatchObject({
      reminder: "day_before",
      remind_at: at(addDays(day, -1), "09:00"),
    });
    const slot = await as(anna, (tx) =>
      createEvent(tx, { kind: "slot", title: "School play", date: day, startTime: "18:00" }),
    );
    await as(anna, (tx) =>
      updateEvent(tx, slot, {
        kind: "slot",
        title: "School play",
        date: day,
        startTime: "18:00",
        reminder: "hour_before",
      }),
    );
    expect(await reminderOf("events", slot)).toMatchObject({
      reminder: "hour_before",
      remind_at: at(day, "17:00"),
    });
    // Saved without a reminder (the switch is off): it keeps its own.
    await as(anna, (tx) =>
      updateEvent(tx, slot, { kind: "slot", title: "School play", date: day, startTime: "19:00" }),
    );
    expect(await reminderOf("events", slot)).toMatchObject({
      reminder: "hour_before",
      remind_at: at(day, "18:00"),
    });
  });

  it("008 AC-4.8 each occurrence has the series' reminder", async () => {
    const first = await as(anna, (tx) =>
      createTask(tx, {
        title: "Take out the bins",
        reminder: "two_days_before",
        repeat: { frequency: "weekly", weekdays: [2], startsOn: addDays(today(), 1) },
      }),
    );
    const { rows } = await sql<{ occurs_on: string; reminder: string; remind_at: Date }>`
      select occurs_on::text, reminder, remind_at from tasks.tasks
      where series_id = (select series_id from tasks.tasks where id = ${first})
      order by occurs_on`.execute(fixtures.db);
    expect(rows.length).toBeGreaterThan(4);
    for (const row of rows) {
      expect(row.reminder).toBe("two_days_before");
      expect(row.remind_at).toEqual(at(addDays(row.occurs_on, -2), "09:00"));
    }
  });

  it("008 AC-4.5 the house default applies to new tasks and events only", async () => {
    const house = await fixtures.houseWithMember("Defaults house");
    const due = addDays(today(), 9);
    expect(await as(house, (tx) => getHouseDefaults(tx))).toEqual({
      taskReminder: "day_before",
      eventReminder: "day_before",
    });
    const before = await as(house, (tx) => createTask(tx, { title: "Old one", dueOn: due }));
    await as(house, (tx) =>
      setHouseDefaults(tx, { taskReminder: "two_days_before", eventReminder: "week_before" }),
    );
    expect(await as(house, (tx) => getHouseDefaults(tx))).toEqual({
      taskReminder: "two_days_before",
      eventReminder: "week_before",
    });
    const after = await as(house, (tx) => createTask(tx, { title: "New one", dueOn: due }));
    const event = await as(house, (tx) =>
      createEvent(tx, { kind: "all_day", title: "Picnic", date: due }),
    );
    expect((await reminderOf("tasks", before)).reminder).toBe("day_before");
    expect((await reminderOf("tasks", after)).reminder).toBe("two_days_before");
    expect((await reminderOf("events", event)).reminder).toBe("week_before");
    // Chosen on the form, it wins over the default.
    const chosen = await as(house, (tx) =>
      createTask(tx, { title: "Chosen", dueOn: due, reminder: "none" }),
    );
    expect(await reminderOf("tasks", chosen)).toMatchObject({ reminder: "none", remind_at: null });
    // "1 hour before" isn't a default.
    await expect(
      as(house, (tx) =>
        setHouseDefaults(tx, { taskReminder: "hour_before", eventReminder: "day_before" }),
      ),
    ).rejects.toThrow();
  });

  it("008 AC-4.6 existing tasks and events get a day-before reminder and past ones are never sent", async () => {
    // Rows as they were before this feature: no reminder time yet.
    const past = addDays(today(), -3);
    const future = addDays(today(), 6);
    const { rows } = await sql<{ id: string; title: string }>`
      insert into tasks.tasks (house_id, type, title, due_on) values
        (${anna.houseId}, 'todo', 'Old past', ${past}),
        (${anna.houseId}, 'todo', 'Old future', ${future}),
        (${anna.houseId}, 'todo', 'Old undated', null)
      returning id, title`.execute(fixtures.db);
    const { rows: events } = await sql<{ id: string }>`
      insert into tasks.events (house_id, title, kind, starts_at) values
        (${anna.houseId}, 'Old slot', 'slot', ${at(future, "20:00")})
      returning id`.execute(fixtures.db);
    const idOf = (title: string) => rows.find((row) => row.title === title)!.id;

    // The migration's filling-in part, in a transaction that's rolled back:
    // it runs over every row, as it did once on release.
    const migration = readFileSync("supabase/migrations/0026_reminders.sql", "utf8");
    const fillIn = migration.slice(migration.indexOf("update tasks.tasks t"));
    await expect(
      fixtures.db.transaction().execute(async (tx) => {
        await sql.raw(fillIn).execute(tx);
        const read = async (table: "tasks" | "events", id: string) =>
          (
            await sql<ReminderRow>`select reminder, remind_at, reminded_for from ${sql.table(`tasks.${table}`)}
              where id = ${id}`.execute(tx)
          ).rows[0]!;
        expect(await read("tasks", idOf("Old past"))).toEqual({
          reminder: "day_before",
          remind_at: at(addDays(past, -1), "09:00"),
          reminded_for: at(addDays(past, -1), "09:00"),
        });
        expect(await read("tasks", idOf("Old future"))).toEqual({
          reminder: "day_before",
          remind_at: at(addDays(future, -1), "09:00"),
          reminded_for: null,
        });
        expect((await read("tasks", idOf("Old undated"))).remind_at).toBeNull();
        expect(await read("events", events[0]!.id)).toMatchObject({
          remind_at: at(addDays(future, -1), "20:00"),
          reminded_for: null,
        });
        throw new Error("roll back");
      }),
    ).rejects.toThrow("roll back");
  });
});

/** The reminders job, run at `now`. */
const runJob = (now: Date) => withSystemTransaction((tx) => sendDueReminders(tx, now), fixtures.db);

/** A member's reminders about something. */
async function remindersOf(member: TestMember, subjectId: string) {
  const { rows } = await sql<{ type: string; params: Record<string, unknown>; actions: string[] }>`
    select type, params, actions from notifications.queue
    where member_id = ${member.memberId} and subject_id = ${subjectId}
      and type in ('task_reminder', 'event_reminder')
    order by created_at`.execute(fixtures.db);
  return rows;
}

const after = (moment: Date | null, minutes = 1) => new Date(moment!.getTime() + minutes * 60_000);

describe("sending reminders (T014)", () => {
  it("008 AC-4.2 a task's reminder goes to its assignee, and none while it's open", async () => {
    const ben = await fixtures.memberWithLogin(anna.houseId, "adult", "Ben");
    const due = addDays(today(), 3);
    const todo = await as(anna, (tx) =>
      createTask(tx, { title: "Order the cake", dueOn: due, assigneeId: ben.memberId }),
    );
    const open = await as(anna, (tx) => createTask(tx, { title: "Nobody's yet", dueOn: due }));
    const appointment = await as(anna, (tx) =>
      createTask(tx, {
        type: "appointment",
        title: "Vet",
        date: due,
        startTime: "10:00",
        assigneeId: ben.memberId,
      }),
    );
    const { remind_at } = await reminderOf("tasks", todo);
    // Not yet: nothing.
    await runJob(after(remind_at, -1));
    expect(await remindersOf(ben, todo)).toEqual([]);

    await runJob(after(remind_at));
    expect(await remindersOf(ben, todo)).toEqual([
      { type: "task_reminder", params: { title: "Order the cake", on: due }, actions: ["done"] },
    ]);
    expect((await reminderOf("tasks", todo)).reminded_for).toEqual(remind_at);
    // An Open task has nobody to remind; it's handled all the same.
    const { rows } = await sql<{ count: number }>`
      select count(*)::int as count from notifications.queue where subject_id = ${open}`.execute(
      fixtures.db,
    );
    expect(rows[0]!.count).toBe(0);
    expect((await reminderOf("tasks", open)).reminded_for).not.toBeNull();
    // An appointment: Open only (no Done), at its time.
    await runJob(after((await reminderOf("tasks", appointment)).remind_at));
    expect(await remindersOf(ben, appointment)).toEqual([
      {
        type: "task_reminder",
        params: { title: "Vet", at: at(due, "10:00").toISOString() },
        actions: [],
      },
    ]);
  });

  it("008 AC-4.2 a task Done before its reminder gets none", async () => {
    const id = await as(anna, (tx) =>
      createTask(tx, {
        title: "Done early",
        dueOn: addDays(today(), 3),
        assigneeId: anna.memberId,
      }),
    );
    await as(anna, (tx) => markDone(tx, id, { seenStatus: "accepted" }));
    await runJob(after((await reminderOf("tasks", id)).remind_at));
    expect(await remindersOf(anna, id)).toEqual([]);
  });

  it("008 AC-4.3 an event's reminder goes to its adult participants", async () => {
    const ben = await fixtures.memberWithLogin(anna.houseId, "adult", "Ben");
    const dana = await fixtures.memberWithLogin(anna.houseId, "adult", "Dana");
    const kid = await fixtures.kidIn(anna.houseId, "Kid");
    const day = addDays(today(), 5);
    const event = await as(anna, (tx) =>
      createEvent(tx, {
        kind: "all_day",
        title: "Sports day",
        date: day,
        participants: [ben.memberId, kid],
        guests: ["Grandpa"],
      }),
    );
    await runJob(after((await reminderOf("events", event)).remind_at));
    expect(await remindersOf(ben, event)).toEqual([
      { type: "event_reminder", params: { title: "Sports day", on: day }, actions: [] },
    ]);
    // Not taking part: none.
    expect(await remindersOf(dana, event)).toEqual([]);
    const { rows } = await sql<{ count: number }>`
      select count(*)::int as count from notifications.queue where member_id = ${kid}`.execute(
      fixtures.db,
    );
    expect(rows[0]!.count).toBe(0);
  });

  it("008 AC-4.6 a reminder whose time passed before the release is never sent", async () => {
    const ben = await fixtures.memberWithLogin(anna.houseId, "adult", "Ben");
    const id = await as(anna, (tx) =>
      createTask(tx, { title: "Long ago", dueOn: addDays(today(), 4), assigneeId: ben.memberId }),
    );
    const { remind_at } = await reminderOf("tasks", id);
    // Found more than a day late (the job was down): handled, not sent.
    await runJob(after(remind_at, 25 * 60));
    expect(await remindersOf(ben, id)).toEqual([]);
    expect((await reminderOf("tasks", id)).reminded_for).toEqual(remind_at);
    // And a time already handled (as the filling-in marks past ones) is never sent.
    await runJob(after(remind_at, 2));
    expect(await remindersOf(ben, id)).toEqual([]);
  });

  it("008 AC-4.7 a reminder follows a new date and is sent once per date", async () => {
    const ben = await fixtures.memberWithLogin(anna.houseId, "adult", "Ben");
    const first = addDays(today(), 3);
    const id = await as(anna, (tx) =>
      createTask(tx, { title: "Move me", dueOn: first, assigneeId: ben.memberId }),
    );
    const firstTime = (await reminderOf("tasks", id)).remind_at;
    await runJob(after(firstTime));
    // The job twice sends once.
    await runJob(after(firstTime, 2));
    expect(await remindersOf(ben, id)).toHaveLength(1);

    // Moved to later: sent again for the new date, once.
    const later = addDays(today(), 8);
    await as(anna, (tx) => updateTask(tx, id, { dueOn: later }));
    const secondTime = (await reminderOf("tasks", id)).remind_at;
    expect(secondTime).toEqual(at(addDays(later, -1), "09:00"));
    await runJob(after(secondTime));
    await runJob(after(secondTime, 3));
    expect((await remindersOf(ben, id)).map((row) => row.params.on)).toEqual([first, later]);
  });

  it("008 AC-4.7 a reminder still waiting to go is withdrawn when it stops applying", async () => {
    // Reminders held back (quiet hours, for example) are still unsent when things change.
    const ben = await fixtures.memberWithLogin(anna.houseId, "adult", "Ben");
    const withdrawn = async (subjectId: string) => {
      const { rows } = await sql<{ withdrawn: boolean }>`
        select withdrawn_at is not null as withdrawn from notifications.queue
        where subject_id = ${subjectId} and type in ('task_reminder', 'event_reminder')
        order by created_at`.execute(fixtures.db);
      return rows.map((row) => row.withdrawn);
    };
    const due = addDays(today(), 3);
    const make = (title: string) =>
      as(anna, (tx) => createTask(tx, { title, dueOn: due, assigneeId: ben.memberId }));

    // A new date.
    const moved = await make("Moved while waiting");
    await runJob(after((await reminderOf("tasks", moved)).remind_at));
    expect(await withdrawn(moved)).toEqual([false]);
    await as(anna, (tx) => updateTask(tx, moved, { dueOn: addDays(today(), 9) }));
    expect(await withdrawn(moved)).toEqual([true]);

    // Given to someone else.
    const given = await make("Given away while waiting");
    await runJob(after((await reminderOf("tasks", given)).remind_at));
    await as(anna, (tx) =>
      updateTask(tx, given, { assigneeId: anna.memberId, seenStatus: "waiting" }),
    );
    expect(await withdrawn(given)).toEqual([true]);

    // A title change keeps it.
    const renamed = await make("Renamed while waiting");
    await runJob(after((await reminderOf("tasks", renamed)).remind_at));
    await as(anna, (tx) => updateTask(tx, renamed, { title: "Renamed, still mine" }));
    expect(await withdrawn(renamed)).toEqual([false]);

    // An event deleted.
    const event = await as(anna, (tx) =>
      createEvent(tx, {
        kind: "all_day",
        title: "Deleted while waiting",
        date: addDays(today(), 5),
        participants: [ben.memberId],
        guests: [],
      }),
    );
    await runJob(after((await reminderOf("events", event)).remind_at));
    expect(await withdrawn(event)).toEqual([false]);
    await as(anna, (tx) => deleteEvent(tx, event));
    expect(await withdrawn(event)).toEqual([true]);
  });
});
