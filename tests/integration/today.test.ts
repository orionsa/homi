import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction, type Transaction } from "@/lib/db/transaction";
import { listCurrentListCounts } from "@/modules/shopping";
import { listEventsComingUp, listOpenDueSoon, listToday, type TodayItem } from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 008, T018 (AC-8.2 – AC-8.5, module part; research R13): what Today's
// sections read. Each test has its own house (Asia/Jerusalem), and a fixed
// "now" in 2027 so the dates don't depend on when the tests run.

const fixtures = new Fixtures();
let anna: TestMember;
let ben: TestMember;

const as = <R>(member: TestMember, step: (tx: Transaction) => Promise<R>) =>
  withUserTransaction(member.user, step, fixtures.db);

/** 10:00 on 10 March 2027 in Israel (UTC+2 until the end of March). */
const NOW = new Date("2027-03-10T08:00:00Z");

type TaskValues = {
  title: string;
  type?: "todo" | "appointment";
  due_on?: string;
  starts_at?: string;
  status?: "open" | "waiting" | "accepted" | "done" | "cancelled";
  assignee_id?: string;
  deleted?: boolean;
};

async function addTask(houseId: string, values: TaskValues): Promise<string> {
  const status = values.status ?? "open";
  const done = status === "done";
  const cancelled = status === "cancelled";
  const { rows } = await sql<{ id: string }>`
    insert into tasks.tasks (house_id, type, title, due_on, starts_at, status, assignee_id,
      status_before_done, done_at, done_by, cancelled_at, cancelled_by, deleted_at)
    values (${houseId}, ${values.type ?? "todo"}, ${values.title}, ${values.due_on ?? null},
      ${values.starts_at ?? null}, ${status}, ${values.assignee_id ?? null},
      ${done ? "open" : null}, ${done ? NOW : null}, ${done ? anna.memberId : null},
      ${cancelled ? NOW : null}, ${cancelled ? anna.memberId : null},
      ${values.deleted ? NOW : null})
    returning id`.execute(fixtures.db);
  return rows[0]!.id;
}

type EventValues = {
  title: string;
  kind: "slot" | "all_day" | "days";
  starts_at?: string;
  ends_at?: string;
  start_on?: string;
  end_on?: string;
  deleted?: boolean;
};

async function addEvent(houseId: string, values: EventValues): Promise<string> {
  const { rows } = await sql<{ id: string }>`
    insert into tasks.events (house_id, title, kind, starts_at, ends_at, start_on, end_on, deleted_at)
    values (${houseId}, ${values.title}, ${values.kind}, ${values.starts_at ?? null},
      ${values.ends_at ?? null}, ${values.start_on ?? null}, ${values.end_on ?? null},
      ${values.deleted ? NOW : null})
    returning id`.execute(fixtures.db);
  return rows[0]!.id;
}

const titles = (items: TodayItem[]) =>
  items.map((item) => (item.kind === "task" ? item.task.title : item.event.title));

beforeAll(async () => {
  requireSupabaseApi();
  anna = await fixtures.houseWithMember("Today house");
  ben = await fixtures.memberWithLogin(anna.houseId, "adult", "Today Ben");
});

afterAll(() => fixtures.cleanUp());

describe("Today's sections", () => {
  it("008 AC-8.2 today lists appointments by time, all-day and multi-day events, to-dos due today and my overdue ones", async () => {
    const house = anna.houseId;
    // Times on Israel's clocks: 17:00, 08:30, 12:00.
    await addTask(house, {
      title: "Dentist",
      type: "appointment",
      starts_at: "2027-03-10T15:00:00Z",
    });
    await addEvent(house, {
      title: "Breakfast meeting",
      kind: "slot",
      starts_at: "2027-03-10T06:30:00Z",
      ends_at: "2027-03-10T07:30:00Z",
    });
    await addTask(house, {
      title: "Car service",
      type: "appointment",
      starts_at: "2027-03-10T10:00:00Z",
      status: "accepted",
      assignee_id: ben.memberId,
    });
    await addEvent(house, { title: "School trip", kind: "all_day", start_on: "2027-03-10" });
    await addEvent(house, {
      title: "Grandparents visit",
      kind: "days",
      start_on: "2027-03-09",
      end_on: "2027-03-11",
    });
    await addTask(house, { title: "Water the plants", due_on: "2027-03-10" });
    // Anna's own overdue to-do, and Ben's, which only Ben sees.
    await addTask(house, {
      title: "Return the books",
      due_on: "2027-03-07",
      status: "accepted",
      assignee_id: anna.memberId,
    });
    await addTask(house, {
      title: "Ben's old errand",
      due_on: "2027-03-08",
      status: "waiting",
      assignee_id: ben.memberId,
    });
    // Left out: done, cancelled, deleted, open overdue, another day, a deleted event.
    await addTask(house, { title: "Done today", due_on: "2027-03-10", status: "done" });
    await addTask(house, { title: "Cancelled today", due_on: "2027-03-10", status: "cancelled" });
    await addTask(house, { title: "Deleted today", due_on: "2027-03-10", deleted: true });
    await addTask(house, { title: "Open and late", due_on: "2027-03-01" });
    await addTask(house, { title: "Tomorrow", due_on: "2027-03-11" });
    await addEvent(house, {
      title: "Deleted fair",
      kind: "all_day",
      start_on: "2027-03-10",
      deleted: true,
    });
    await addEvent(house, { title: "Yesterday's fair", kind: "all_day", start_on: "2027-03-09" });

    const forAnna = await as(anna, (tx) => listToday(tx, NOW));
    expect(titles(forAnna)).toEqual([
      "Breakfast meeting",
      "Car service",
      "Dentist",
      // Events without a time, by their first day: the visit began yesterday.
      "Grandparents visit",
      "School trip",
      "Water the plants",
      "Return the books",
    ]);
    const overdue = forAnna.find(
      (item) => item.kind === "task" && item.task.title === "Return the books",
    );
    expect(overdue).toMatchObject({ kind: "task", task: { overdue: true } });

    const forBen = await as(ben, (tx) => listToday(tx, NOW));
    expect(titles(forBen)).toContain("Ben's old errand");
    expect(titles(forBen)).not.toContain("Return the books");
  });

  it("008 AC-8.2 today follows the house's clocks around midnight", async () => {
    const house = (await fixtures.houseWithMember("Midnight house")).houseId;
    const person = await fixtures.memberWithLogin(house, "adult", "Midnight person");
    await addTask(house, { title: "Tuesday's to-do", due_on: "2027-03-09" });
    await addTask(house, { title: "Wednesday's to-do", due_on: "2027-03-10" });
    // 23:30 on Tuesday 9 March in UTC is already 01:30 on Wednesday in Israel.
    const lateUtc = new Date("2027-03-09T23:30:00Z");
    expect(titles(await as(person, (tx) => listToday(tx, lateUtc)))).toEqual(["Wednesday's to-do"]);
    // 21:30 UTC on Tuesday is 23:30 in Israel: still Tuesday.
    const lateHere = new Date("2027-03-09T21:30:00Z");
    expect(titles(await as(person, (tx) => listToday(tx, lateHere)))).toEqual(["Tuesday's to-do"]);
  });

  it("008 AC-8.3 coming up lists events in the next 3 days", async () => {
    const house = (await fixtures.houseWithMember("Coming up house")).houseId;
    const person = await fixtures.memberWithLogin(house, "adult", "Coming up person");
    await addEvent(house, { title: "Today's fair", kind: "all_day", start_on: "2027-03-10" });
    await addEvent(house, {
      title: "Concert",
      kind: "slot",
      starts_at: "2027-03-12T18:00:00Z",
      ends_at: "2027-03-12T20:00:00Z",
    });
    await addEvent(house, { title: "Tomorrow's trip", kind: "all_day", start_on: "2027-03-11" });
    await addEvent(house, {
      title: "Long weekend",
      kind: "days",
      start_on: "2027-03-13",
      end_on: "2027-03-15",
    });
    await addEvent(house, { title: "Too far", kind: "all_day", start_on: "2027-03-14" });
    await addEvent(house, {
      title: "Deleted party",
      kind: "all_day",
      start_on: "2027-03-11",
      deleted: true,
    });
    const events = await as(person, (tx) => listEventsComingUp(tx, 3, NOW));
    expect(events.map((event) => event.title)).toEqual([
      "Tomorrow's trip",
      "Concert",
      "Long weekend",
    ]);
  });

  it("008 AC-8.4 the open pool due within 2 days", async () => {
    const house = (await fixtures.houseWithMember("Open pool house")).houseId;
    const person = await fixtures.memberWithLogin(house, "adult", "Open pool person");
    await addTask(house, { title: "Due today", due_on: "2027-03-10" });
    await addTask(house, { title: "Due the day after tomorrow", due_on: "2027-03-12" });
    // 13 March 09:00 is more than 48 hours after 10 March 10:00.
    await addTask(house, { title: "Due in three days", due_on: "2027-03-13" });
    await addTask(house, {
      title: "Plumber tomorrow",
      type: "appointment",
      starts_at: "2027-03-11T07:00:00Z",
    });
    await addTask(house, {
      title: "Plumber this morning",
      type: "appointment",
      starts_at: "2027-03-10T06:00:00Z",
    });
    await addTask(house, {
      title: "Someone's already",
      due_on: "2027-03-11",
      status: "accepted",
      assignee_id: person.memberId,
    });
    await addTask(house, { title: "Late and open", due_on: "2027-03-09" });
    const soon = await as(person, (tx) => listOpenDueSoon(tx, NOW));
    expect(soon.map((task) => task.title)).toEqual([
      "Due today",
      "Plumber tomorrow",
      "Due the day after tomorrow",
    ]);
  });

  it("008 AC-8.5 each current shopping list with its item count", async () => {
    const house = await fixtures.houseWithMember("Shopping counts house");
    await sql`select finance.add_default_categories(${house.houseId}::uuid)`.execute(fixtures.db);
    await sql`
      select shopping.add_main_list(${house.houseId}::uuid, (
        select id from finance.categories
        where house_id = ${house.houseId} and default_key = 'supermarket'))`.execute(fixtures.db);
    const rows = await fixtures.shoppingRowsIn(house.houseId);
    // Supermarket has nothing on it yet; the other list has one item.
    const counts = await as(house, (tx) => listCurrentListCounts(tx));
    expect(counts).toEqual([
      expect.objectContaining({ id: rows["shopping.lists"].id, isMain: false, itemCount: 1 }),
    ]);
    // Two items on Supermarket: it comes first.
    await sql`
      insert into shopping.trip_items (house_id, trip_id, name, group_key)
      select ${house.houseId}, t.id, n, 'dairy'
      from shopping.trips t join shopping.lists l on l.id = t.list_id,
           unnest(array['Milk', 'Eggs']) n
      where l.house_id = ${house.houseId} and l.is_main and t.finished_at is null`.execute(
      fixtures.db,
    );
    const after = await as(house, (tx) => listCurrentListCounts(tx));
    expect(after.map((list) => [list.isMain, list.itemCount])).toEqual([
      [true, 2],
      [false, 1],
    ]);
  });
});
