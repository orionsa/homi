import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import {
  cancelTask,
  createTask,
  DONE_PAGE_SIZE,
  listTasks,
  markDone,
  type TaskStatus,
} from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 007, T010: the task lists — what each tab holds, their order, and
// the filters of "All tasks" and "Done" (research R6).

const fixtures = new Fixtures();
let adult: TestMember;
let partner: TestMember;
/** One task in each status, made by the caller of the lists. */
const byStatus = {} as Record<TaskStatus, string>;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.houseWithMember("Lists house");
  partner = await fixtures.memberWithLogin(adult.houseId, "adult", "Partner");

  byStatus.open = await as(adult, (tx) => createTask(tx, { title: "Open one" }));
  byStatus.waiting = await as(adult, (tx) =>
    createTask(tx, { title: "Waiting one", assigneeId: partner.memberId }),
  );
  byStatus.accepted = await as(adult, (tx) =>
    createTask(tx, { title: "Accepted one", assigneeId: adult.memberId }),
  );
  byStatus.done = await as(adult, (tx) =>
    createTask(tx, { title: "Done one", assigneeId: adult.memberId }),
  );
  await as(adult, (tx) => markDone(tx, byStatus.done, { seenStatus: "accepted" }));
  byStatus.cancelled = await as(adult, (tx) => createTask(tx, { title: "Cancelled one" }));
  await as(adult, (tx) => cancelTask(tx, byStatus.cancelled, { seenStatus: "open" }));
});

afterAll(() => fixtures.cleanUp());

describe("the tabs (AC-4.1)", () => {
  it("007 AC-4.1 each tab holds exactly its statuses", async () => {
    const holds = {
      mine: ["accepted"],
      open: ["open"],
      all: ["open", "waiting", "accepted"],
      done: ["done", "cancelled"],
    } as const;
    for (const [view, statuses] of Object.entries(holds)) {
      const shown = ids(await as(adult, (tx) => listTasks(tx, view)));
      for (const status of Object.keys(byStatus) as TaskStatus[]) {
        const expected = (statuses as readonly TaskStatus[]).includes(status);
        expect(shown.includes(byStatus[status]), `${view} with ${status}`).toBe(expected);
      }
    }
    // "My tasks" is the caller's own: the partner's is empty of the adult's accepted task.
    expect(ids(await as(partner, (tx) => listTasks(tx, "mine")))).not.toContain(byStatus.accepted);
  });
});

describe("the order (AC-4.2)", () => {
  it("007 AC-4.2 tasks are ordered by when they're due, undated last", async () => {
    const house = await fixtures.houseWithMember("Order house");
    const make = (input: Record<string, unknown>) => as(house, (tx) => createTask(tx, input));
    const undatedOld = await make({ title: "Undated, older" });
    // Newer by a moment, so "newest first" among undated has an order to keep.
    await fixtures.db
      .updateTable("tasks.tasks")
      .set({ created_at: sql<Date>`now() - interval '1 hour'` })
      .where("id", "=", undatedOld)
      .execute();
    const undatedNew = await make({ title: "Undated, newer" });
    const dueLater = await make({ title: "Due on the 12th", dueOn: "2030-05-12" });
    // 01:00 in Israel on the 11th (22:00 UTC on the 10th): after the 11th's start in
    // Israel (00:00 there), but before it if a due date were read as UTC midnight.
    const appointment = await make({
      type: "appointment",
      title: "Early on the 11th",
      date: "2030-05-11",
      startTime: "01:00",
    });
    const dueSameDay = await make({ title: "Due on the 11th", dueOn: "2030-05-11" });
    const dueEarlier = await make({ title: "Due on the 1st", dueOn: "2030-05-01" });

    for (const view of ["open", "all"]) {
      expect(ids(await as(house, (tx) => listTasks(tx, view)))).toEqual([
        dueEarlier,
        dueSameDay,
        appointment,
        dueLater,
        undatedNew,
        undatedOld,
      ]);
    }
  });

  it("'Done' is newest first, 50 a page, and the next page starts after the last one", async () => {
    const house = await fixtures.houseWithMember("Done pages house");
    const made: string[] = [];
    for (let count = 0; count < DONE_PAGE_SIZE + 2; count += 1) {
      made.push(
        await as(house, (tx) =>
          createTask(tx, { title: `Done ${count}`, assigneeId: house.memberId }),
        ),
      );
    }
    // Each finished a minute after the one before.
    await fixtures.db
      .updateTable("tasks.tasks")
      .set({
        status: "done",
        done_at: sql<Date>`now() - interval '1 day' + (
          (select position from unnest(${sql.val(made)}::uuid[]) with ordinality as made(id, position)
           where made.id = tasks.tasks.id) * interval '1 minute')`,
        done_by: house.memberId,
        status_before_done: "accepted",
      })
      .where("id", "in", made)
      .execute();

    const newestFirst = [...made].reverse();
    const first = await as(house, (tx) => listTasks(tx, "done"));
    expect(ids(first)).toEqual(newestFirst.slice(0, DONE_PAGE_SIZE));
    const second = await as(house, (tx) => listTasks(tx, "done", { before: first.at(-1)?.id }));
    expect(ids(second)).toEqual(newestFirst.slice(DONE_PAGE_SIZE));

    // The page's last task is put back ("Not done after all"): "Older tasks"
    // starts again from the newest rather than showing nothing.
    const last = first.at(-1)!.id;
    await fixtures.db
      .updateTable("tasks.tasks")
      .set({ status: "accepted", done_at: null, done_by: null, status_before_done: null })
      .where("id", "=", last)
      .execute();
    const again = await as(house, (tx) => listTasks(tx, "done", { before: last }));
    expect(ids(again)[0]).toBe(newestFirst[0]);
  });
});

describe("filters (AC-4.3)", () => {
  it("007 AC-4.3 filters combine and clear", async () => {
    const house = await fixtures.houseWithMember("Filters house");
    const other = await fixtures.memberWithLogin(house.houseId, "adult", "Other");
    const child = await fixtures.kidIn(house.houseId, "Yael");
    const make = (input: Record<string, unknown>) => as(house, (tx) => createTask(tx, input));
    const forChild = await make({ title: "For Yael", forWhom: [child] });
    const forChildAppointment = await make({
      type: "appointment",
      title: "Yael's checkup",
      date: "2030-02-02",
      startTime: "10:00",
      forWhom: [child],
    });
    const othersTask = await make({ title: "Other's job", assigneeId: other.memberId });
    const mine = await make({ title: "My job", assigneeId: house.memberId });

    const all = (filters: Record<string, unknown>) =>
      as(house, (tx) => listTasks(tx, "all", filters)).then(ids);

    expect((await all({ for: child })).sort()).toEqual([forChild, forChildAppointment].sort());
    expect(await all({ for: child, type: "appointment" })).toEqual([forChildAppointment]);
    expect(await all({ assignee: other.memberId })).toEqual([othersTask]);
    expect(await all({ status: "waiting" })).toEqual([othersTask]);
    expect(await all({ status: "accepted", assignee: house.memberId })).toEqual([mine]);
    expect(await all({ assignee: other.memberId, status: "accepted" })).toEqual([]);
    // Cleared: everything again. A value that isn't a filter is dropped, not refused.
    expect((await all({})).length).toBe(4);
    expect((await all({ type: "party", for: "nobody" })).length).toBe(4);

    // "Done" takes the same filters.
    await as(house, (tx) => markDone(tx, mine, { seenStatus: "accepted" }));
    await as(house, (tx) => cancelTask(tx, forChild, { seenStatus: "open" }));
    const done = (filters: Record<string, unknown>) =>
      as(house, (tx) => listTasks(tx, "done", filters)).then(ids);
    expect(await done({ status: "cancelled" })).toEqual([forChild]);
    expect(await done({ for: child })).toEqual([forChild]);
    expect(await done({ assignee: house.memberId })).toEqual([mine]);

    // The other tabs ignore filters.
    expect(
      ids(await as(house, (tx) => listTasks(tx, "open", { type: "todo", for: child }))),
    ).toEqual([forChildAppointment]);
  });
});
