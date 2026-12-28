import { setTimeout as wait } from "node:timers/promises";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import {
  cancelTask,
  createTask,
  deleteTask,
  getTask,
  listDeletedTasks,
  listTasks,
  markDone,
  restoreTask,
  takeTask,
  TaskError,
  undoDone,
  updateTask,
} from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 007, T005: to-dos in the tasks module — adding, taking, done, not
// done after all, cancelling, deleting and restoring, and the basic lists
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
  adult = await fixtures.houseWithMember("To-do house");
  partner = await fixtures.memberWithLogin(adult.houseId, "adult", "Partner");
  kid = await fixtures.kidIn(adult.houseId, "Noam");
});

afterAll(() => fixtures.cleanUp());

describe("adding a to-do (AC-1.1, AC-1.2, AC-1.4)", () => {
  it("007 AC-1.1 a to-do keeps its title, due date, for whom and description, and who created it", async () => {
    const id = await as(adult, (tx) =>
      createTask(tx, {
        title: "  Fix   the sink ",
        dueOn: "2027-03-04",
        forWhom: [kid, partner.memberId, kid],
        description: "The kitchen one\nnot the bathroom",
      }),
    );
    const task = await as(partner, (tx) => getTask(tx, id));
    expect(task).toMatchObject({
      type: "todo",
      title: "Fix the sink",
      dueOn: "2027-03-04",
      description: "The kitchen one\nnot the bathroom",
      status: "open",
    });
    expect(task.forWhom.map((person) => person.id).sort()).toEqual([kid, partner.memberId].sort());
    expect(task.createdBy?.id).toBe(adult.memberId);
  });

  it("refuses for whom outside the house's active members, and an empty title", async () => {
    const outsider = await fixtures.houseWithMember("Other house");
    await expect(
      as(adult, (tx) => createTask(tx, { title: "Hm", forWhom: [outsider.memberId] })),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(as(adult, (tx) => createTask(tx, { title: "   " }))).rejects.toThrow();
  });

  it("007 AC-1.2 a task with no assignee is Open and in the open pool", async () => {
    const id = await as(adult, (tx) => createTask(tx, { title: "Buy light bulbs" }));
    const task = await as(adult, (tx) => getTask(tx, id));
    expect(task.status).toBe("open");
    expect(task.assignee).toBeNull();
    expect(ids(await as(partner, (tx) => listTasks(tx, "open")))).toContain(id);
    expect(ids(await as(adult, (tx) => listTasks(tx, "mine")))).not.toContain(id);
  });

  it("007 AC-1.4 choosing yourself is Accepted", async () => {
    const id = await as(adult, (tx) =>
      createTask(tx, { title: "Call the plumber", assigneeId: adult.memberId }),
    );
    const task = await as(adult, (tx) => getTask(tx, id));
    expect(task.status).toBe("accepted");
    expect(task.assignee?.id).toBe(adult.memberId);
    expect(task.assignedBy?.id).toBe(adult.memberId);
    expect(ids(await as(adult, (tx) => listTasks(tx, "mine")))).toContain(id);
    expect(ids(await as(adult, (tx) => listTasks(tx, "open")))).not.toContain(id);
  });
});

describe("taking a task (AC-1.3)", () => {
  it("007 AC-1.3 I'll take it makes the caller the assignee, Accepted", async () => {
    const id = await as(adult, (tx) => createTask(tx, { title: "Water the plants" }));
    await as(partner, (tx) => takeTask(tx, id));
    const task = await as(partner, (tx) => getTask(tx, id));
    expect(task.status).toBe("accepted");
    expect(task.assignee?.id).toBe(partner.memberId);
    expect(ids(await as(partner, (tx) => listTasks(tx, "mine")))).toContain(id);
    expect(ids(await as(partner, (tx) => listTasks(tx, "open")))).not.toContain(id);
  });

  it("007 AC-1.3 the first take wins", async () => {
    const id = await as(adult, (tx) => createTask(tx, { title: "Take out the recycling" }));
    // Two transactions at once: the first holds the row a moment before it
    // commits; the second starts once the first has taken it (its lock is held).
    let taken!: () => void;
    const firstHasLock = new Promise<void>((resolve) => (taken = resolve));
    const results = await Promise.allSettled([
      as(adult, async (tx) => {
        try {
          await takeTask(tx, id);
        } finally {
          taken();
        }
        await wait(300);
      }),
      (async () => {
        await firstHasLock;
        return as(partner, (tx) => takeTask(tx, id));
      })(),
    ]);
    expect(results[0].status).toBe("fulfilled");
    expect(results[1].status).toBe("rejected");
    const refusal = (results[1] as PromiseRejectedResult).reason as TaskError;
    expect(refusal).toBeInstanceOf(TaskError);
    expect(refusal.code).toBe("changed");
    expect(refusal.now).toEqual({ status: "accepted", assigneeId: adult.memberId });
    expect((await as(adult, (tx) => getTask(tx, id))).assignee?.id).toBe(adult.memberId);
  });
});

describe("done, not done and cancelled (AC-1.6–1.8)", () => {
  it("007 AC-1.6 any adult marks any task done, with who and when", async () => {
    const id = await as(adult, (tx) =>
      createTask(tx, { title: "Pay the gardener", assigneeId: adult.memberId }),
    );
    await as(partner, (tx) => markDone(tx, id, { seenStatus: "accepted" }));
    const task = await as(adult, (tx) => getTask(tx, id));
    expect(task.status).toBe("done");
    expect(task.doneBy?.id).toBe(partner.memberId);
    expect(task.doneAt).toBeInstanceOf(Date);
    expect(ids(await as(adult, (tx) => listTasks(tx, "done")))).toContain(id);
    expect(ids(await as(adult, (tx) => listTasks(tx, "mine")))).not.toContain(id);
    // Someone who saw it before it was done is told what happened.
    await expect(
      as(adult, (tx) => markDone(tx, id, { seenStatus: "accepted" })),
    ).rejects.toMatchObject({ code: "changed", now: { status: "done" } });
  });

  it("007 AC-1.7 not done after all goes back to the status before", async () => {
    const open = await as(adult, (tx) => createTask(tx, { title: "Clean the gutters" }));
    const mine = await as(adult, (tx) =>
      createTask(tx, { title: "Renew the parking permit", assigneeId: adult.memberId }),
    );
    for (const [id, before] of [
      [open, "open"],
      [mine, "accepted"],
    ] as const) {
      await as(adult, (tx) => markDone(tx, id, { seenStatus: before }));
      await as(partner, (tx) => undoDone(tx, id));
      const task = await as(adult, (tx) => getTask(tx, id));
      expect(task.status).toBe(before);
      expect(task.doneBy).toBeNull();
      expect(task.doneAt).toBeNull();
    }
    expect((await as(adult, (tx) => getTask(tx, mine))).assignee?.id).toBe(adult.memberId);
  });

  it("007 AC-1.8 a cancelled task leaves the open pool and my tasks and is listed in done", async () => {
    const open = await as(adult, (tx) => createTask(tx, { title: "Paint the fence" }));
    const mine = await as(adult, (tx) =>
      createTask(tx, { title: "Book the hall", assigneeId: adult.memberId }),
    );
    await as(adult, (tx) => cancelTask(tx, open, { seenStatus: "open" }));
    await as(partner, (tx) => cancelTask(tx, mine, { seenStatus: "accepted" }));
    expect(ids(await as(adult, (tx) => listTasks(tx, "open")))).not.toContain(open);
    expect(ids(await as(adult, (tx) => listTasks(tx, "mine")))).not.toContain(mine);
    const done = await as(adult, (tx) => listTasks(tx, "done"));
    expect(
      done.filter((task) => [open, mine].includes(task.id)).map((task) => task.status),
    ).toEqual(["cancelled", "cancelled"]);
    // Newest first: the one cancelled last comes first.
    expect(ids(done).indexOf(mine)).toBeLessThan(ids(done).indexOf(open));
    expect((await as(adult, (tx) => getTask(tx, mine))).cancelledBy?.id).toBe(partner.memberId);
    await expect(
      as(adult, (tx) => markDone(tx, mine, { seenStatus: "cancelled" })),
    ).rejects.toMatchObject({ code: "invalid" });
  });
});

describe("editing, deleting and restoring (AC-1.9, AC-1.10)", () => {
  it("007 AC-1.9 an edit changes the task's fields", async () => {
    const id = await as(adult, (tx) =>
      createTask(tx, { title: "Fix the door", dueOn: "2027-01-10", forWhom: [kid] }),
    );
    await as(partner, (tx) =>
      updateTask(tx, id, {
        title: "Fix the front door",
        dueOn: null,
        description: "It squeaks",
        forWhom: [adult.memberId],
      }),
    );
    // Then the other adult edits only the title: the later save wins, the rest stays.
    await as(adult, (tx) => updateTask(tx, id, { title: "Oil the front door" }));
    const task = await as(adult, (tx) => getTask(tx, id));
    expect(task).toMatchObject({
      title: "Oil the front door",
      dueOn: null,
      description: "It squeaks",
    });
    expect(task.forWhom.map((person) => person.id)).toEqual([adult.memberId]);
    // Choosing yourself, then nobody: Accepted, then Open.
    await as(partner, (tx) =>
      updateTask(tx, id, { assigneeId: partner.memberId, seenStatus: "open" }),
    );
    expect((await as(adult, (tx) => getTask(tx, id))).status).toBe("accepted");
    await as(partner, (tx) => updateTask(tx, id, { assigneeId: null, seenStatus: "accepted" }));
    expect((await as(adult, (tx) => getTask(tx, id))).status).toBe("open");
  });

  it("007 AC-1.10 a deleted task leaves every list and is restored unchanged", async () => {
    const id = await as(adult, (tx) =>
      createTask(tx, { title: "Order firewood", assigneeId: adult.memberId, forWhom: [kid] }),
    );
    const before = await as(adult, (tx) => getTask(tx, id));
    await as(partner, (tx) => deleteTask(tx, id));
    for (const view of ["mine", "open", "done"] as const) {
      expect(ids(await as(adult, (tx) => listTasks(tx, view)))).not.toContain(id);
    }
    await expect(as(adult, (tx) => getTask(tx, id))).rejects.toMatchObject({ code: "not-found" });
    const deleted = await as(adult, (tx) => listDeletedTasks(tx));
    expect(deleted[0]).toMatchObject({ id, title: "Order firewood" });
    expect(deleted[0]?.deletedBy?.id).toBe(partner.memberId);

    await as(adult, (tx) => restoreTask(tx, id));
    expect(await as(adult, (tx) => getTask(tx, id))).toEqual(before);
    expect(ids(await as(adult, (tx) => listDeletedTasks(tx)))).not.toContain(id);
  });

  it("another house's task is not found", async () => {
    const other = await fixtures.houseWithMember("Next door");
    const id = await as(adult, (tx) => createTask(tx, { title: "Ours" }));
    type Step = (tx: Parameters<typeof getTask>[0]) => Promise<unknown>;
    const steps: Step[] = [
      (tx) => getTask(tx, id),
      (tx) => takeTask(tx, id),
      (tx) => deleteTask(tx, id),
      (tx) => updateTask(tx, id, { title: "Theirs" }),
    ];
    for (const step of steps) {
      await expect(as(other, step)).rejects.toMatchObject({ code: "not-found" });
    }
  });
});

describe("overdue (AC-1.11)", () => {
  it("007 AC-1.11 a to-do due before today is overdue", async () => {
    const yesterday = await as(adult, (tx) =>
      createTask(tx, { title: "Return the library books", dueOn: dayFromToday(-1) }),
    );
    const today = await as(adult, (tx) =>
      createTask(tx, { title: "Feed the cat", dueOn: dayFromToday(0) }),
    );
    const doneLate = await as(adult, (tx) =>
      createTask(tx, { title: "Late but done", dueOn: dayFromToday(-3) }),
    );
    await as(adult, (tx) => markDone(tx, doneLate, { seenStatus: "open" }));
    const open = await as(adult, (tx) => listTasks(tx, "open"));
    expect(open.find((task) => task.id === yesterday)?.overdue).toBe(true);
    expect(open.find((task) => task.id === today)?.overdue).toBe(false);
    expect((await as(adult, (tx) => getTask(tx, doneLate))).overdue).toBe(false);
    // Soonest due first: yesterday's before today's.
    expect(ids(open).indexOf(yesterday)).toBeLessThan(ids(open).indexOf(today));
  });
});

describe("who may act", () => {
  it("a removed member can't add or read tasks", async () => {
    const removed = await fixtures.removedMemberWithLogin(adult.houseId, "Gone");
    await expect(as(removed, (tx) => createTask(tx, { title: "Hi" }))).rejects.toMatchObject({
      code: "not-allowed",
    });
    await expect(as(removed, (tx) => listTasks(tx, "open"))).rejects.toMatchObject({
      code: "not-allowed",
    });
  });

  it("the audit log names who changed a task", async () => {
    const id = await as(adult, (tx) => createTask(tx, { title: "Audited" }));
    await as(partner, (tx) => takeTask(tx, id));
    const { rows } = await sql<{ actor: string | null }>`
      select actor_member_id as actor from platform.audit_log
      where table_name = 'tasks.tasks' and row_id = ${id} and action = 'update'
      order by id desc limit 1`.execute(fixtures.db);
    expect(rows[0]?.actor).toBe(partner.memberId);
  });
});

describe("saving what changes nothing on the task itself", () => {
  it("the assignee it already has, or only who it's for, is saved without an error", async () => {
    const id = await as(adult, (tx) =>
      createTask(tx, { title: "Water the plants", assigneeId: adult.memberId }),
    );
    await as(adult, (tx) =>
      updateTask(tx, id, { assigneeId: adult.memberId, seenStatus: "accepted" }),
    );
    await as(adult, (tx) => updateTask(tx, id, { forWhom: [kid] }));
    const task = await as(adult, (tx) => getTask(tx, id));
    expect(task).toMatchObject({ title: "Water the plants", status: "accepted" });
    expect(task.forWhom.map((person) => person.id)).toEqual([kid]);
  });
});
