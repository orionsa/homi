import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withSystemTransaction, withUserTransaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import {
  addComment,
  addDays,
  answerTask,
  cancelRenewalTask,
  cancelTask,
  createRenewalTask,
  finishRenewalTask,
  getRenewalTasks,
  getTask,
  listRenewalHistory,
  listTasks,
  markDone,
  syncRenewalTask,
  takeTask,
  updateTask,
  zonedMoment,
} from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 010, T002: renewal tasks, the functions documents call in tasks
// (contracts/documents-module.md, "What documents call in tasks"; research R3).
// Documents don't exist yet here, so each test makes up a document id.

const fixtures = new Fixtures();
let dana: TestMember;
let yoni: TestMember;
let kid: string;
const ZONE = "Asia/Jerusalem";

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

const today = () => todayIn(ZONE);

/** A renewal task for a made-up document of Dana's house, created as Dana. */
function newRenewal(
  extra: Partial<{ name: string; dueOn: string; forWhom: string | null; documentId: string }> = {},
) {
  return as(dana, (tx) =>
    createRenewalTask(tx, {
      houseId: dana.houseId,
      timeZone: ZONE,
      documentId: extra.documentId ?? randomUUID(),
      kind: "renew",
      name: extra.name ?? "Car insurance",
      dueOn: extra.dueOn ?? addDays(today(), 20),
      forWhom: extra.forWhom ?? null,
    }),
  );
}

type TaskRow = {
  type: string;
  status: string;
  assignee_id: string | null;
  due_on: string | null;
  title: string;
  reminder: string;
  remind_at: Date | null;
  renewal_document_id: string | null;
  renewal_kind: string | null;
  created_by: string | null;
};

async function rowOf(id: string): Promise<TaskRow> {
  const { rows } = await sql<TaskRow>`
    select type, status, assignee_id, due_on::text as due_on, title, reminder, remind_at,
           renewal_document_id, renewal_kind, created_by
    from tasks.tasks where id = ${id}`.execute(fixtures.db);
  return rows[0]!;
}

beforeAll(async () => {
  requireSupabaseApi();
  dana = await fixtures.houseWithMember("Renewals house");
  yoni = await fixtures.memberWithLogin(dana.houseId, "adult", "Yoni");
  kid = await fixtures.kidIn(dana.houseId, "Noam");
});

afterAll(() => fixtures.cleanUp());

describe("creating a renewal task (AC-4.4, AC-4.5)", () => {
  it("010 AC-4.4 a renewal task is an open-pool to-do with the house's default reminder, and can be taken, assigned, declined and cancelled like any task", async () => {
    const documentId = randomUUID();
    const dueOn = addDays(today(), 20);
    const id = await newRenewal({ documentId, dueOn });
    const row = await rowOf(id);
    expect(row).toMatchObject({
      type: "todo",
      status: "open",
      assignee_id: null,
      due_on: dueOn,
      title: "Car insurance",
      reminder: "day_before",
      renewal_document_id: documentId,
      renewal_kind: "renew",
      created_by: dana.memberId,
    });
    expect(row.remind_at).toEqual(zonedMoment(addDays(dueOn, -1), "09:00", ZONE));
    // In the open pool, like any to-do.
    expect((await as(yoni, (tx) => listTasks(tx, "open"))).map((t) => t.id)).toContain(id);

    // Taken, commented on, and cancelled.
    await as(yoni, (tx) => takeTask(tx, id));
    expect((await rowOf(id)).assignee_id).toBe(yoni.memberId);
    await as(yoni, (tx) => addComment(tx, id, { body: "Calling the agent tomorrow" }));
    await as(yoni, (tx) => cancelTask(tx, id, { seenStatus: "accepted" }));
    expect((await rowOf(id)).status).toBe("cancelled");

    // Assigned and declined: back in the open pool.
    const other = await newRenewal();
    await as(dana, (tx) =>
      updateTask(tx, other, { assigneeId: yoni.memberId, seenStatus: "open" }),
    );
    expect((await rowOf(other)).status).toBe("waiting");
    await as(yoni, (tx) =>
      answerTask(tx, other, { answer: "decline", reason: "Abroad", seenStatus: "waiting" }),
    );
    expect((await rowOf(other)).status).toBe("open");
  });

  it("010 AC-4.4 a renewal task made by the job is created by nobody (Homi)", async () => {
    const id = await withSystemTransaction(
      (tx) =>
        createRenewalTask(tx, {
          houseId: dana.houseId,
          timeZone: ZONE,
          documentId: randomUUID(),
          kind: "car_test",
          name: "Mazda 3",
          dueOn: addDays(today(), 10),
          forWhom: null,
        }),
      fixtures.db,
    );
    expect(await rowOf(id)).toMatchObject({ created_by: null, renewal_kind: "car_test" });
  });

  it("010 AC-4.5 a renewal task's for-whom is the member passed in, or none", async () => {
    const forKid = await newRenewal({ name: "Noam's passport", forWhom: kid });
    expect((await as(dana, (tx) => getTask(tx, forKid))).forWhom.map((p) => p.id)).toEqual([kid]);
    const forNobody = await newRenewal({ name: "Home insurance" });
    expect((await as(dana, (tx) => getTask(tx, forNobody))).forWhom).toEqual([]);
  });

  it("a member who has left isn't added to a new renewal task, and stays on one that names them", async () => {
    const leaving = await fixtures.kidIn(dana.houseId, "Leaving");
    const named = await newRenewal({ forWhom: leaving });
    await sql`update identity.members set removed_at = now() where id = ${leaving}`.execute(
      fixtures.db,
    );
    const created = await newRenewal({ forWhom: leaving });
    expect((await as(dana, (tx) => getTask(tx, created))).forWhom).toEqual([]);
    await as(dana, (tx) =>
      syncRenewalTask(tx, {
        houseId: dana.houseId,
        timeZone: ZONE,
        taskId: named,
        kind: "renew",
        name: "Car insurance",
        dueOn: addDays(today(), 21),
        forWhom: leaving,
      }),
    );
    expect((await as(dana, (tx) => getTask(tx, named))).forWhom.map((p) => p.id)).toEqual([
      leaving,
    ]);
  });
});

describe("keeping it in step with its document (AC-4.6)", () => {
  it("010 AC-4.6 syncRenewalTask moves the due date and the reminder of an open renewal task, and leaves a done one alone", async () => {
    const id = await newRenewal({ dueOn: addDays(today(), 20) });
    const newDue = addDays(today(), 12);
    await as(dana, (tx) =>
      syncRenewalTask(tx, {
        houseId: dana.houseId,
        timeZone: ZONE,
        taskId: id,
        kind: "car_test",
        name: "Car insurance (Mazda)",
        dueOn: newDue,
        forWhom: kid,
      }),
    );
    const row = await rowOf(id);
    expect(row).toMatchObject({
      due_on: newDue,
      title: "Car insurance (Mazda)",
      renewal_kind: "car_test",
    });
    expect(row.remind_at).toEqual(zonedMoment(addDays(newDue, -1), "09:00", ZONE));
    expect((await as(dana, (tx) => getTask(tx, id))).forWhom.map((p) => p.id)).toEqual([kid]);

    // Accepted counts as open too.
    await as(yoni, (tx) => takeTask(tx, id));
    await as(dana, (tx) =>
      syncRenewalTask(tx, {
        houseId: dana.houseId,
        timeZone: ZONE,
        taskId: id,
        kind: "renew",
        name: "Car insurance",
        dueOn: addDays(today(), 14),
        forWhom: null,
      }),
    );
    expect(await rowOf(id)).toMatchObject({ due_on: addDays(today(), 14), title: "Car insurance" });

    // Done: left alone.
    await as(yoni, (tx) => markDone(tx, id, { seenStatus: "accepted" }));
    const synced = await as(dana, (tx) =>
      syncRenewalTask(tx, {
        houseId: dana.houseId,
        timeZone: ZONE,
        taskId: id,
        kind: "renew",
        name: "Renamed later",
        dueOn: addDays(today(), 40),
        forWhom: null,
      }),
    );
    expect(synced).toBe(false);
    expect(await rowOf(id)).toMatchObject({ due_on: addDays(today(), 14), title: "Car insurance" });
  });

  it("finishRenewalTask marks an open renewal task done by the signed-in adult; cancelRenewalTask cancels one", async () => {
    const toFinish = await newRenewal();
    await as(yoni, (tx) => finishRenewalTask(tx, { houseId: dana.houseId, taskId: toFinish }));
    const done = (await getRenewal(toFinish))!;
    expect(done.status).toBe("done");
    expect(done.doneBy?.id).toBe(yoni.memberId);

    const toCancel = await newRenewal();
    await as(dana, (tx) => cancelRenewalTask(tx, { houseId: dana.houseId, taskId: toCancel }));
    expect((await rowOf(toCancel)).status).toBe("cancelled");

    // Already done or cancelled: nothing happens, nothing is refused.
    await as(dana, (tx) => cancelRenewalTask(tx, { houseId: dana.houseId, taskId: toFinish }));
    await as(dana, (tx) => finishRenewalTask(tx, { houseId: dana.houseId, taskId: toCancel }));
    expect((await rowOf(toFinish)).status).toBe("done");
    expect((await rowOf(toCancel)).status).toBe("cancelled");
  });

  it("the renewal functions leave ordinary tasks and other houses alone", async () => {
    const ordinary = await as(dana, (tx) =>
      sql<{ id: string }>`
        insert into tasks.tasks (house_id, type, title, status)
        values (${dana.houseId}, 'todo', 'Water the plants', 'open') returning id`.execute(tx),
    );
    const plainId = ordinary.rows[0]!.id;
    await as(dana, (tx) => cancelRenewalTask(tx, { houseId: dana.houseId, taskId: plainId }));
    await as(dana, (tx) =>
      syncRenewalTask(tx, {
        houseId: dana.houseId,
        timeZone: ZONE,
        taskId: plainId,
        kind: "renew",
        name: "Changed",
        dueOn: today(),
        forWhom: null,
      }),
    );
    expect(await rowOf(plainId)).toMatchObject({ status: "open", title: "Water the plants" });

    const outsider = await fixtures.houseWithMember("Other renewals house");
    const ours = await newRenewal();
    await expect(
      as(outsider, (tx) => cancelRenewalTask(tx, { houseId: dana.houseId, taskId: ours })),
    ).rejects.toMatchObject({ code: "not-found" });
    expect(await as(outsider, (tx) => getRenewalTasks(tx, outsider.houseId, [ours]))).toEqual(
      new Map(),
    );
  });
});

async function getRenewal(id: string) {
  return (await as(dana, (tx) => getRenewalTasks(tx, dana.houseId, [id]))).get(id);
}

describe("reading renewal tasks", () => {
  it("getRenewalTasks answers status, assignee, done by and at, and deleted", async () => {
    const open = await newRenewal();
    const taken = await newRenewal();
    await as(yoni, (tx) => takeTask(tx, taken));
    const done = await newRenewal();
    await as(dana, (tx) => markDone(tx, done, { seenStatus: "open" }));
    const deleted = await newRenewal();
    await sql`update tasks.tasks set deleted_at = now() where id = ${deleted}`.execute(fixtures.db);

    const states = await as(dana, (tx) =>
      getRenewalTasks(tx, dana.houseId, [open, taken, done, deleted]),
    );
    expect(states.get(open)).toMatchObject({ status: "open", assignee: null, deleted: false });
    expect(states.get(taken)).toMatchObject({
      status: "accepted",
      assignee: { id: yoni.memberId, name: "Yoni" },
    });
    expect(states.get(done)).toMatchObject({ status: "done", doneBy: { id: dana.memberId } });
    expect(states.get(done)!.doneAt).toBeInstanceOf(Date);
    expect(states.get(deleted)).toMatchObject({ deleted: true });
  });

  it("listRenewalHistory answers only done renewal tasks of that document, newest first", async () => {
    const documentId = randomUUID();
    const first = await newRenewal({ documentId, dueOn: "2025-03-31" });
    await as(dana, (tx) => markDone(tx, first, { seenStatus: "open" }));
    const second = await newRenewal({ documentId, dueOn: "2026-03-31" });
    await as(yoni, (tx) => markDone(tx, second, { seenStatus: "open" }));
    // Open, cancelled and another document's: not in it.
    await newRenewal({ documentId });
    const cancelled = await newRenewal({ documentId });
    await as(dana, (tx) => cancelTask(tx, cancelled, { seenStatus: "open" }));
    const elsewhere = await newRenewal();
    await as(dana, (tx) => markDone(tx, elsewhere, { seenStatus: "open" }));

    const history = await as(dana, (tx) => listRenewalHistory(tx, dana.houseId, documentId));
    expect(history.map((entry) => [entry.taskId, entry.dueOn, entry.doneBy?.id])).toEqual([
      [second, "2026-03-31", yoni.memberId],
      [first, "2025-03-31", dana.memberId],
    ]);
  });
});
