import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withSystemTransaction, withUserTransaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import {
  addDays,
  createTask,
  createUpcomingOccurrences,
  deleteTask,
  listDeletedTasks,
  markDone,
  restoreTask,
  updateTask,
  weekdayOf,
} from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 007, T019: "just this one" and "from now on" for changing and
// deleting an occurrence of a repeating task (AC-9.6, AC-9.7; research R5).
// Each test has a house of its own, so "every task of the house" is one
// repeating task and what became of it.

const fixtures = new Fixtures();
const today = () => todayIn("Asia/Jerusalem");
const daysLater = (days: number) => new Date(Date.now() + days * 86_400_000);

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

type Row = {
  id: string;
  title: string;
  occurs_on: string;
  occurrence_number: number;
  series_id: string;
  detached: boolean;
  status: string;
  assignee_id: string | null;
};

/** The house's tasks that aren't deleted, by date. */
async function tasksOf(member: TestMember): Promise<Row[]> {
  const { rows } = await sql<Row>`
    select id, title, occurs_on::text, occurrence_number, series_id, detached, status, assignee_id
    from tasks.tasks
    where house_id = ${member.houseId} and deleted_at is null
    order by occurs_on, created_at`.execute(fixtures.db);
  return rows;
}

async function seriesOf(id: string) {
  const { rows } = await sql<{
    starts_on: string;
    ends_on: string | null;
    end_count: number | null;
  }>`
    select starts_on::text, ends_on::text, end_count from tasks.series where id = ${id}`.execute(
    fixtures.db,
  );
  return rows[0]!;
}

/** A house with two adults. */
async function house(name: string): Promise<[TestMember, TestMember]> {
  const adult = await fixtures.houseWithMember(name);
  const partner = await fixtures.memberWithLogin(adult.houseId, "adult", `${name} partner`);
  return [adult, partner];
}

beforeAll(() => requireSupabaseApi());
afterAll(() => fixtures.cleanUp());

describe("changing an occurrence (AC-9.6)", () => {
  it("007 AC-9.6 an occurrence needs just this one or from now on", async () => {
    const [adult] = await house("Scope house");
    const first = await as(adult, (tx) =>
      createTask(tx, { title: "Daily", repeat: { frequency: "daily", startsOn: today() } }),
    );
    await expect(
      as(adult, (tx) => updateTask(tx, first, { title: "No scope" })),
    ).rejects.toMatchObject({ code: "series-scope-needed" });
    await expect(as(adult, (tx) => deleteTask(tx, first))).rejects.toMatchObject({
      code: "series-scope-needed",
    });
    // A task that doesn't repeat needs none, and a rule is only for "from now on".
    const single = await as(adult, (tx) => createTask(tx, { title: "Once" }));
    await as(adult, (tx) => updateTask(tx, single, { title: "Once again" }));
    await expect(
      as(adult, (tx) =>
        updateTask(tx, first, { repeat: { frequency: "daily", startsOn: today() } }, "one"),
      ),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("007 AC-9.6 just this one changes one occurrence; from now on changes it and later ones not edited alone, never past ones", async () => {
    const [adult] = await house("Edit house");
    await as(adult, (tx) =>
      createTask(tx, {
        title: "Water the plants",
        repeat: { frequency: "daily", startsOn: today(), endCount: 10 },
      }),
    );
    const start = await tasksOf(adult);
    expect(start).toHaveLength(10);

    // Just this one: only #2, marked as changed on its own; and #7 too.
    await as(adult, (tx) => updateTask(tx, start[2]!.id, { title: "Water the cactus" }, "one"));
    await as(adult, (tx) => updateTask(tx, start[7]!.id, { title: "Water the roses" }, "one"));
    let now = await tasksOf(adult);
    expect(now.map((task) => task.title)).toEqual([
      ...Array(2).fill("Water the plants"),
      "Water the cactus",
      ...Array(4).fill("Water the plants"),
      "Water the roses",
      ...Array(2).fill("Water the plants"),
    ]);
    expect(now.filter((task) => task.detached).map((task) => task.id)).toEqual([
      start[2]!.id,
      start[7]!.id,
    ]);

    // From now on, from #5: #5, #6, #8 and #9 change; #7 (changed alone) and #0–#4 don't.
    await as(adult, (tx) => updateTask(tx, start[5]!.id, { title: "Water the garden" }, "later"));
    now = await tasksOf(adult);
    expect(now.map((task) => task.id)).toEqual(start.map((task) => task.id));
    expect(now.map((task) => task.title)).toEqual([
      ...Array(2).fill("Water the plants"),
      "Water the cactus",
      ...Array(2).fill("Water the plants"),
      "Water the garden",
      "Water the garden",
      "Water the roses",
      "Water the garden",
      "Water the garden",
    ]);
    // The old series ends the day before; the new one starts there with what's left of the 10.
    const oldSeries = await seriesOf(start[0]!.series_id);
    const newSeries = await seriesOf(now[5]!.series_id);
    expect(oldSeries.ends_on).toBe(addDays(start[5]!.occurs_on, -1));
    expect(newSeries).toMatchObject({ starts_on: start[5]!.occurs_on, end_count: 5 });
    // Every later one moved to the new series, renumbered; #7 as it was, still changed alone.
    expect(now.slice(5).map((task) => task.occurrence_number)).toEqual([0, 1, 2, 3, 4]);
    expect(new Set(now.slice(5).map((task) => task.series_id)).size).toBe(1);
    expect(now[7]).toMatchObject({ title: "Water the roses", detached: true });
    expect(now.slice(0, 5).every((task) => task.series_id === start[0]!.series_id)).toBe(true);
  });

  it("007 AC-9.6 from now on with new days replaces the later occurrences, leaving past ones and one changed alone", async () => {
    const [adult] = await house("New days house");
    await as(adult, (tx) =>
      createTask(tx, {
        title: "Take out the trash",
        repeat: { frequency: "weekly", weekdays: [0, 3], startsOn: today() },
      }),
    );
    const start = await tasksOf(adult);
    await as(adult, (tx) => updateTask(tx, start[4]!.id, { title: "Big trash day" }, "one"));

    await as(adult, (tx) =>
      updateTask(
        tx,
        start[2]!.id,
        {
          title: "Recycling",
          repeat: { frequency: "weekly", weekdays: [1], startsOn: start[2]!.occurs_on },
        },
        "later",
      ),
    );
    const now = await tasksOf(adult);
    // #0 and #1 as they were; #4 (changed alone) too, on its old day.
    expect(
      now.filter((task) => task.title === "Take out the trash").map((task) => task.id),
    ).toEqual([start[0]!.id, start[1]!.id]);
    expect(now.find((task) => task.id === start[4]!.id)?.title).toBe("Big trash day");
    // From #2's date on, Mondays only, as new occurrences.
    const recycling = now.filter((task) => task.title === "Recycling");
    expect(recycling.length).toBeGreaterThan(5);
    expect(recycling.every((task) => weekdayOf(task.occurs_on) === 1)).toBe(true);
    expect(recycling.every((task) => task.occurs_on >= start[2]!.occurs_on)).toBe(true);
    expect(recycling.map((task) => task.id)).not.toContain(start[3]!.id);
    // The replaced ones aren't in "Deleted": nobody deleted them.
    expect(await as(adult, (tx) => listDeletedTasks(tx))).toEqual([]);
    await expect(as(adult, (tx) => restoreTask(tx, start[3]!.id))).rejects.toMatchObject({
      code: "not-found",
    });
  });

  it("007 AC-9.6 from now on keeps each turn of the rotation, and a new rotation gives new turns", async () => {
    const [adult, partner] = await house("Turns house");
    await as(adult, (tx) =>
      createTask(tx, {
        title: "Cook dinner",
        rotation: [adult.memberId, partner.memberId],
        repeat: { frequency: "daily", startsOn: today() },
      }),
    );
    const start = await tasksOf(adult);
    const turn = (row: Row) =>
      row.occurrence_number % 2 === 0 ? adult.memberId : partner.memberId;

    await as(adult, (tx) => updateTask(tx, start[3]!.id, { title: "Cook lunch" }, "later"));
    let now = await tasksOf(adult);
    expect(now.map((task) => task.assignee_id)).toEqual(start.map(turn));
    // The job carries the rotation on in the same order.
    await withSystemTransaction((tx) => createUpcomingOccurrences(tx, daysLater(2)), fixtures.db);
    now = await tasksOf(adult);
    expect(now.length).toBe(start.length + 2);
    const byDay = now.map((task, index) => (index % 2 === 0 ? adult.memberId : partner.memberId));
    expect(now.map((task) => task.assignee_id)).toEqual(byDay);

    // A new rotation from #10: the partner first. Their turns wait; the adult's are accepted.
    await as(adult, (tx) =>
      updateTask(
        tx,
        now[10]!.id,
        { rotation: [partner.memberId, adult.memberId], seenStatus: now[10]!.status as "accepted" },
        "later",
      ),
    );
    const after = await tasksOf(adult);
    expect(after.slice(0, 10).map((task) => task.assignee_id)).toEqual(byDay.slice(0, 10));
    for (const [index, task] of after.slice(10).entries()) {
      const expected = index % 2 === 0 ? partner.memberId : adult.memberId;
      expect(task.assignee_id, task.occurs_on).toBe(expected);
      expect(task.status, task.occurs_on).toBe(
        expected === adult.memberId ? "accepted" : "waiting",
      );
    }
  });
});

describe("deleting an occurrence (AC-9.7)", () => {
  it("007 AC-9.7 deleting from now on is one item in deleted and restores the same occurrences", async () => {
    const [adult] = await house("Delete house");
    await as(adult, (tx) =>
      createTask(tx, { title: "Feed the cat", repeat: { frequency: "daily", startsOn: today() } }),
    );
    const start = await tasksOf(adult);

    // Just this one: #1 alone, one item.
    await as(adult, (tx) => deleteTask(tx, start[1]!.id, "one"));
    // #6 is done: deleting from #4 on leaves it.
    await as(adult, (tx) => markDone(tx, start[6]!.id, { seenStatus: "open" }));
    await as(adult, (tx) => deleteTask(tx, start[4]!.id, "later"));

    const left = await tasksOf(adult);
    expect(left.map((task) => task.id)).toEqual([
      start[0]!.id,
      start[2]!.id,
      start[3]!.id,
      start[6]!.id,
    ]);
    const { rows: stamps } = await sql<{ n: number }>`
      select count(distinct deleted_at)::int as n from tasks.tasks
      where id = any(${start
        .slice(4)
        .filter((_, i) => i !== 2)
        .map((task) => task.id)})`.execute(fixtures.db);
    expect(stamps[0]!.n).toBe(1);

    const deleted = await as(adult, (tx) => listDeletedTasks(tx));
    expect(deleted.map(({ id, count }) => ({ id, count }))).toEqual([
      { id: start[4]!.id, count: start.length - 5 },
      { id: start[1]!.id, count: 1 },
    ]);
    // The daily job adds nothing while it's deleted.
    await withSystemTransaction((tx) => createUpcomingOccurrences(tx, daysLater(1)), fixtures.db);
    expect(await tasksOf(adult)).toHaveLength(4);

    // Restoring brings back the same rows, and the series goes on.
    await as(adult, (tx) => restoreTask(tx, start[4]!.id));
    const back = await tasksOf(adult);
    expect(back.map((task) => task.id)).toEqual(
      start.filter((_, i) => i !== 1).map((task) => task.id),
    );
    await withSystemTransaction((tx) => createUpcomingOccurrences(tx, daysLater(1)), fixtures.db);
    expect((await tasksOf(adult)).length).toBe(back.length + 1);

    await as(adult, (tx) => restoreTask(tx, start[1]!.id));
    expect((await tasksOf(adult)).map((task) => task.id)).toContain(start[1]!.id);
    expect(await as(adult, (tx) => listDeletedTasks(tx))).toEqual([]);
  });
});

describe("from now on with earlier changes (review fixes)", () => {
  const job = () =>
    withSystemTransaction((tx) => createUpcomingOccurrences(tx, new Date()), fixtures.db);
  const datesFrom = (rows: Row[], day: string) =>
    rows.filter((row) => row.occurs_on >= day).map((row) => row.occurs_on);

  it("007 AC-9.6 a date deleted just this one stays deleted after a from now on change", async () => {
    const [adult] = await house("Kept gap house");
    await as(adult, (tx) =>
      createTask(tx, { title: "Daily", repeat: { frequency: "daily", startsOn: today() } }),
    );
    const start = await tasksOf(adult);
    await as(adult, (tx) => deleteTask(tx, start[4]!.id, "one"));
    await as(adult, (tx) => updateTask(tx, start[2]!.id, { title: "Daily walk" }, "later"));
    // New dates too, so the new series makes its own (the case that brought the gap back).
    await as(adult, (tx) =>
      updateTask(
        tx,
        start[1]!.id,
        { repeat: { frequency: "weekly", weekdays: [0, 1, 2, 3, 4, 5, 6], startsOn: today() } },
        "later",
      ),
    );
    await job();
    const dates = (await tasksOf(adult)).map((row) => row.occurs_on);
    expect(dates).not.toContain(start[4]!.occurs_on);
    expect(new Set(dates).size).toBe(dates.length);
    // Restoring that date brings back one row for it.
    await as(adult, (tx) => restoreTask(tx, start[4]!.id));
    const again = (await tasksOf(adult)).map((row) => row.occurs_on);
    expect(again.filter((day) => day === start[4]!.occurs_on)).toHaveLength(1);
  });

  it("007 AC-9.6 from now on reaches a series split off at a later date", async () => {
    const [adult] = await house("Chain change house");
    await as(adult, (tx) =>
      createTask(tx, { title: "Daily", repeat: { frequency: "daily", startsOn: today() } }),
    );
    const start = await tasksOf(adult);
    await as(adult, (tx) => updateTask(tx, start[6]!.id, { title: "Later name" }, "later"));
    await as(adult, (tx) => updateTask(tx, start[2]!.id, { title: "Earlier name" }, "later"));
    await job();
    const rows = await tasksOf(adult);
    expect(rows.slice(0, 2).map((row) => row.title)).toEqual(["Daily", "Daily"]);
    expect(new Set(rows.slice(2).map((row) => row.title))).toEqual(new Set(["Earlier name"]));
    expect(datesFrom(rows, start[2]!.occurs_on)).toEqual(datesFrom(start, start[2]!.occurs_on));
    expect(new Set(rows.map((row) => row.series_id)).size).toBe(2);
  });

  it("007 AC-9.7 deleting from now on reaches a series split off later, and restoring brings every date back", async () => {
    const [adult] = await house("Chain delete house");
    await as(adult, (tx) =>
      createTask(tx, { title: "Daily", repeat: { frequency: "daily", startsOn: today() } }),
    );
    const start = await tasksOf(adult);
    await as(adult, (tx) => updateTask(tx, start[6]!.id, { title: "Later name" }, "later"));
    await as(adult, (tx) => deleteTask(tx, start[2]!.id, "later"));
    await job();
    expect((await tasksOf(adult)).map((row) => row.occurs_on)).toEqual(
      start.slice(0, 2).map((row) => row.occurs_on),
    );
    expect(await as(adult, (tx) => listDeletedTasks(tx))).toHaveLength(1);
    await as(adult, (tx) => restoreTask(tx, start[2]!.id));
    await job();
    const back = await tasksOf(adult);
    expect(back.map((row) => row.occurs_on)).toEqual(start.map((row) => row.occurs_on));
  });

  it("007 AC-9.7 a done occurrence kept by a from now on delete is a task of its own", async () => {
    const [adult] = await house("Kept done house");
    await as(adult, (tx) =>
      createTask(tx, { title: "Daily", repeat: { frequency: "daily", startsOn: today() } }),
    );
    const start = await tasksOf(adult);
    await as(adult, (tx) => markDone(tx, start[3]!.id, { seenStatus: "open" }));
    await as(adult, (tx) => deleteTask(tx, start[1]!.id, "later"));
    // No scope needed any more: its series is gone.
    await as(adult, (tx) => updateTask(tx, start[3]!.id, { title: "Walked anyway" }));
    await as(adult, (tx) => deleteTask(tx, start[3]!.id));
    expect((await tasksOf(adult)).map((row) => row.id)).toEqual([start[0]!.id]);
  });

  it("007 AC-9.4 ending the turns from now on gives every later date to one adult", async () => {
    const [adult, partner] = await house("End turns house");
    await as(adult, (tx) =>
      createTask(tx, {
        title: "Trash",
        repeat: { frequency: "daily", startsOn: today() },
        rotation: [adult.memberId, partner.memberId],
      }),
    );
    const start = await tasksOf(adult);
    await as(adult, (tx) =>
      updateTask(
        tx,
        start[2]!.id,
        { rotation: null, assigneeId: adult.memberId, seenStatus: start[2]!.status },
        "later",
      ),
    );
    await job();
    const rows = await tasksOf(adult);
    expect(rows.slice(0, 2).map((row) => row.assignee_id)).toEqual([
      adult.memberId,
      partner.memberId,
    ]);
    expect(new Set(rows.slice(2).map((row) => row.assignee_id))).toEqual(new Set([adult.memberId]));
  });
});
