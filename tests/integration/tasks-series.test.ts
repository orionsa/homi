import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withSystemTransaction, withUserTransaction } from "@/lib/db/transaction";
import { tasksOccurrencesJob } from "@/lib/jobs/tasksOccurrences";
import { todayIn } from "@/lib/months";
import {
  addDays,
  answerTask,
  cancelTask,
  createTask,
  createUpcomingOccurrences,
  listTasks,
  markDone,
  occurrenceDates,
  updateTask,
} from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 007, T018: repeating tasks — the series, its occurrences 60 days
// ahead, acceptances, rotation and the daily job (AC-9.2–9.5; research R5).

const fixtures = new Fixtures();
const ZONE = "Asia/Jerusalem";
let adult: TestMember;
let partner: TestMember;
let third: TestMember;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

type Occurrence = {
  id: string;
  occurs_on: string;
  occurrence_number: number;
  status: string;
  assignee_id: string | null;
  due_on: string | null;
};

/** A series' occurrences that aren't deleted, earliest first, straight from the database. */
async function occurrencesOf(taskId: string): Promise<Occurrence[]> {
  const { rows } = await sql<Occurrence>`
    select id, occurs_on::text, occurrence_number, status, assignee_id, due_on::text
    from tasks.tasks
    where series_id = (select series_id from tasks.tasks where id = ${taskId})
      and deleted_at is null
    order by occurs_on`.execute(fixtures.db);
  return rows;
}

const today = () => todayIn(ZONE);

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.houseWithMember("Series house");
  partner = await fixtures.memberWithLogin(adult.houseId, "adult", "Series partner");
  third = await fixtures.memberWithLogin(adult.houseId, "adult", "Series third");
});

afterAll(() => fixtures.cleanUp());

describe("a series and its occurrences (AC-9.2)", () => {
  it("007 AC-9.2 a series makes each occurrence a task of its own, 60 days ahead", async () => {
    const first = await as(adult, (tx) =>
      createTask(tx, {
        title: "Water the plants",
        repeat: { frequency: "daily", startsOn: today() },
      }),
    );
    const daily = await occurrencesOf(first);
    // Today and the next 60 days, each its own open task, numbered from 0.
    expect(daily).toHaveLength(61);
    expect(daily[0]).toMatchObject({ id: first, occurs_on: today(), occurrence_number: 0 });
    expect(daily.at(-1)!.occurs_on).toBe(addDays(today(), 60));
    expect(daily.every((task, index) => task.occurrence_number === index)).toBe(true);
    expect(daily.every((task) => task.status === "open" && task.due_on === task.occurs_on)).toBe(
      true,
    );
    // They're ordinary tasks in the lists.
    const pool = await as(partner, (tx) => listTasks(tx, "open"));
    expect(pool.filter((task) => task.title === "Water the plants")).toHaveLength(61);

    // A weekly appointment on two days: exactly the rule's dates, at its time.
    const weekly = await as(adult, (tx) =>
      createTask(tx, {
        type: "appointment",
        title: "Swimming",
        date: today(),
        startTime: "17:00",
        endTime: "18:00",
        location: "The pool",
        repeat: { frequency: "weekly", weekdays: [0, 3], startsOn: today() },
      }),
    );
    const swims = await occurrencesOf(weekly);
    const expected = occurrenceDates(
      { frequency: "weekly", interval: 1, weekdays: [0, 3], startsOn: today() },
      today(),
      addDays(today(), 60),
    );
    expect(swims.map((task) => task.occurs_on)).toEqual(expected.map(({ day }) => day));
    const { rows } = await sql<{ starts_at: Date; location: string }>`
      select starts_at, location from tasks.tasks where id = ${swims[0]!.id}`.execute(fixtures.db);
    expect(rows[0]!.location).toBe("The pool");
    expect(
      new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, timeStyle: "short" }).format(
        rows[0]!.starts_at,
      ),
    ).toBe("17:00");
  });

  it("007 AC-9.2 the first occurrence is made even when it's further than 60 days away", async () => {
    const start = addDays(today(), 100);
    const first = await as(adult, (tx) =>
      createTask(tx, {
        title: "Renew the passport",
        repeat: { frequency: "yearly", startsOn: start },
      }),
    );
    expect((await occurrencesOf(first)).map((task) => task.occurs_on)).toEqual([start]);
  });

  it("007 AC-9.1 a rule with no date, or a rotation with one assignee too, is refused", async () => {
    // Weekly on Monday, from a Tuesday to the Thursday after: no Monday in it.
    const tuesday = (() => {
      let day = addDays(today(), 1);
      while (new Date(`${day}T12:00:00Z`).getUTCDay() !== 2) day = addDays(day, 1);
      return day;
    })();
    await expect(
      as(adult, (tx) =>
        createTask(tx, {
          title: "Never",
          repeat: {
            frequency: "weekly",
            weekdays: [1],
            startsOn: tuesday,
            endsOn: addDays(tuesday, 2),
          },
        }),
      ),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      as(adult, (tx) =>
        createTask(tx, {
          title: "Both",
          assigneeId: partner.memberId,
          rotation: [adult.memberId, partner.memberId],
          repeat: { frequency: "daily", startsOn: today() },
        }),
      ),
    ).rejects.toThrow();
    await expect(
      as(adult, (tx) => createTask(tx, { title: "No rule", rotation: [adult.memberId] })),
    ).rejects.toThrow();
  });
});

describe("acceptances and rotation (AC-9.3, AC-9.4)", () => {
  it("007 AC-9.3 accepting one occurrence accepts all of them for that adult", async () => {
    const first = await as(adult, (tx) =>
      createTask(tx, {
        title: "Walk the dog",
        assigneeId: partner.memberId,
        repeat: { frequency: "weekly", weekdays: [1, 4], startsOn: today() },
      }),
    );
    const before = await occurrencesOf(first);
    expect(before.every((task) => task.status === "waiting")).toBe(true);
    expect(before.every((task) => task.assignee_id === partner.memberId)).toBe(true);

    await as(partner, (tx) =>
      answerTask(tx, before[2]!.id, { answer: "accept", seenStatus: "waiting" }),
    );
    expect((await occurrencesOf(first)).every((task) => task.status === "accepted")).toBe(true);

    // Later ones, made by the job, start Accepted too.
    const later = new Date(Date.now() + 10 * 86_400_000);
    await withSystemTransaction((tx) => createUpcomingOccurrences(tx, later), fixtures.db);
    const after = await occurrencesOf(first);
    expect(after.length).toBeGreaterThan(before.length);
    expect(after.every((task) => task.status === "accepted")).toBe(true);
  });

  it("007 AC-9.3 declining one occurrence declines only it", async () => {
    const first = await as(adult, (tx) =>
      createTask(tx, {
        title: "Feed the fish",
        assigneeId: partner.memberId,
        repeat: { frequency: "daily", startsOn: today(), endCount: 3 },
      }),
    );
    const [one, two, three] = await occurrencesOf(first);
    await as(partner, (tx) =>
      answerTask(tx, two!.id, { answer: "decline", seenStatus: "waiting" }),
    );
    expect((await occurrencesOf(first)).map((task) => task.status)).toEqual([
      "waiting",
      "open",
      "waiting",
    ]);
    expect([one, three].every(Boolean)).toBe(true);
  });

  it("007 AC-9.4 rotation assigns in order, waiting until each adult accepts once", async () => {
    // Made by the adult, rotating between the partner, the adult and a third adult.
    const first = await as(adult, (tx) =>
      createTask(tx, {
        title: "Take out the trash",
        rotation: [partner.memberId, adult.memberId, third.memberId],
        repeat: { frequency: "weekly", weekdays: [0, 3], startsOn: today() },
      }),
    );
    const turns = await occurrencesOf(first);
    const order = [partner.memberId, adult.memberId, third.memberId];
    expect(turns.map((task) => task.assignee_id)).toEqual(
      turns.map((task) => order[task.occurrence_number % 3]),
    );
    // The adult chose themself: their turns are Accepted; the others wait.
    for (const task of turns) {
      expect(task.status, task.occurs_on).toBe(
        task.assignee_id === adult.memberId ? "accepted" : "waiting",
      );
    }

    // The partner accepts one turn: all their turns are Accepted; the third's still wait.
    const partnersTurn = turns.find((task) => task.assignee_id === partner.memberId)!;
    await as(partner, (tx) =>
      answerTask(tx, partnersTurn.id, { answer: "accept", seenStatus: "waiting" }),
    );
    for (const task of await occurrencesOf(first)) {
      expect(task.status, task.occurs_on).toBe(
        task.assignee_id === third.memberId ? "waiting" : "accepted",
      );
    }
  });

  it("007 AC-9.4 the rotation goes on without someone who left it, and starts Open with no one", async () => {
    const first = await as(adult, (tx) =>
      createTask(tx, {
        title: "Mop the floor",
        rotation: [adult.memberId, partner.memberId],
        repeat: { frequency: "daily", startsOn: today(), endCount: 80 },
      }),
    );
    const seriesId = (
      await sql<{
        series_id: string;
      }>`select series_id from tasks.tasks where id = ${first}`.execute(fixtures.db)
    ).rows[0]!.series_id;
    // The partner is out of the rotation (as removing them does, AC-10.3).
    await sql`update tasks.series_rotation set deleted_at = now()
              where series_id = ${seriesId} and member_id = ${partner.memberId}`.execute(
      fixtures.db,
    );
    await withSystemTransaction(
      (tx) => createUpcomingOccurrences(tx, new Date(Date.now() + 5 * 86_400_000)),
      fixtures.db,
    );
    const added = (await occurrencesOf(first)).filter((task) => task.occurrence_number > 60);
    expect(added.length).toBeGreaterThan(0);
    expect(added.every((task) => task.assignee_id === adult.memberId)).toBe(true);

    // Nobody left: the next ones start Open.
    await sql`update tasks.series_rotation set deleted_at = now()
              where series_id = ${seriesId}`.execute(fixtures.db);
    await withSystemTransaction(
      (tx) => createUpcomingOccurrences(tx, new Date(Date.now() + 10 * 86_400_000)),
      fixtures.db,
    );
    const latest = (await occurrencesOf(first)).filter((task) => task.occurrence_number > 65);
    expect(latest.length).toBeGreaterThan(0);
    expect(latest.every((task) => task.status === "open" && task.assignee_id === null)).toBe(true);
  });
});

describe("one occurrence at a time (AC-9.5)", () => {
  it("007 AC-9.5 changing one occurrence leaves the others and the order", async () => {
    const first = await as(adult, (tx) =>
      createTask(tx, {
        title: "Cook dinner",
        rotation: [adult.memberId, partner.memberId],
        repeat: { frequency: "daily", startsOn: today() },
      }),
    );
    const before = await occurrencesOf(first);
    const [zero, one, two] = before;

    // Swap a turn: the partner's second day goes to the third adult.
    await as(adult, (tx) =>
      updateTask(tx, one!.id, { assigneeId: third.memberId, seenStatus: "waiting" }),
    );
    await as(adult, (tx) => markDone(tx, zero!.id, { seenStatus: "accepted" }));
    await as(partner, (tx) => cancelTask(tx, two!.id, { seenStatus: "accepted" }));

    const after = await occurrencesOf(first);
    expect(after[0]).toMatchObject({ status: "done" });
    expect(after[1]).toMatchObject({ status: "waiting", assignee_id: third.memberId });
    expect(after[2]).toMatchObject({ status: "cancelled" });
    // Every other occurrence is as it was, and the order is unchanged.
    expect(after.slice(3)).toEqual(before.slice(3));
    await withSystemTransaction(
      (tx) => createUpcomingOccurrences(tx, new Date(Date.now() + 3 * 86_400_000)),
      fixtures.db,
    );
    const later = (await occurrencesOf(first)).slice(before.length);
    expect(later.length).toBe(3);
    expect(later.map((task) => task.assignee_id)).toEqual(
      later.map((task) => (task.occurrence_number % 2 === 0 ? adult.memberId : partner.memberId)),
    );
  });
});

describe("the tasks-occurrences job (AC-9.2)", () => {
  it("007 AC-9.2 running the job twice adds nothing, and a day later adds the next date", async () => {
    const first = await as(adult, (tx) =>
      createTask(tx, {
        title: "Check the mail",
        repeat: { frequency: "daily", startsOn: today() },
      }),
    );
    const before = await occurrencesOf(first);
    await withSystemTransaction((tx) => createUpcomingOccurrences(tx), fixtures.db);
    await withSystemTransaction((tx) => createUpcomingOccurrences(tx), fixtures.db);
    expect(await occurrencesOf(first)).toEqual(before);

    const tomorrow = new Date(Date.now() + 86_400_000);
    await withSystemTransaction((tx) => createUpcomingOccurrences(tx, tomorrow), fixtures.db);
    const after = await occurrencesOf(first);
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after.slice(before.length).map((task) => task.occurs_on)).toEqual([
      addDays(before.at(-1)!.occurs_on, 1),
    ]);
  });

  it("007 AC-9.2 a deleted occurrence isn't made again", async () => {
    const first = await as(adult, (tx) =>
      createTask(tx, { title: "Skip one", repeat: { frequency: "daily", startsOn: today() } }),
    );
    const [, second] = await occurrencesOf(first);
    await sql`update tasks.tasks set deleted_at = now() where id = ${second!.id}`.execute(
      fixtures.db,
    );
    await withSystemTransaction((tx) => createUpcomingOccurrences(tx), fixtures.db);
    expect((await occurrencesOf(first)).map((task) => task.id)).not.toContain(second!.id);
    expect((await occurrencesOf(first)).map((task) => task.occurs_on)).not.toContain(
      second!.occurs_on,
    );
  });

  it("007 AC-9.2 the job adds nothing in production while tasks is off", async () => {
    const first = await as(adult, (tx) =>
      createTask(tx, { title: "Switched off", repeat: { frequency: "daily", startsOn: today() } }),
    );
    const before = await occurrencesOf(first);
    const { rows } = await sql<{ enabled: boolean }>`
      select enabled_in_production as enabled from platform.release_switches
      where feature = 'tasks'`.execute(fixtures.db);
    expect(rows[0]?.enabled).toBe(false);
    // The job's own "today" is the real one, so a day later is simulated by
    // removing the last occurrence's row for good (a test-only shortcut).
    await fixtures.db.connection().execute(async (connection) => {
      await sql`set session_replication_role = replica`.execute(connection);
      try {
        await sql`delete from tasks.tasks where id = ${before.at(-1)!.id}`.execute(connection);
      } finally {
        await sql`set session_replication_role = origin`.execute(connection);
      }
    });

    await withSystemTransaction(
      tasksOccurrencesJob(() => "production"),
      fixtures.db,
    );
    expect(await occurrencesOf(first)).toHaveLength(before.length - 1);
    await withSystemTransaction(
      tasksOccurrencesJob(() => "test"),
      fixtures.db,
    );
    expect(await occurrencesOf(first)).toHaveLength(before.length);
  });

  it("007 AC-9.2 the job is scheduled every day at 02:15 UTC through platform.call_job", async () => {
    const { rows } = await sql<{ schedule: string; command: string; active: boolean }>`
      select schedule, command, active from cron.job where jobname = 'tasks-occurrences'`.execute(
      fixtures.db,
    );
    expect(rows).toEqual([
      {
        schedule: "15 2 * * *",
        command: "select platform.call_job('tasks-occurrences')",
        active: true,
      },
    ]);
  });
});
