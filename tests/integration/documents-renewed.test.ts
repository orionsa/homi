import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { runAction } from "@/app/(app)/(shell)/notifications/act-core";
import { withSystemTransaction, withUserTransaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import {
  createDocument,
  getDocument,
  getRenewalForTask,
  recordRenewal,
  recreateRenewal,
  updateDocument,
} from "@/modules/documents";
import { createBill } from "@/modules/finance";
import { enqueue } from "@/modules/notifications";
import { addDays, cancelTask, deleteTask, markDone, takeTask, undoDone } from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 010, T019: entering the new expiry date, and the renewal task's
// other endings (research R9; AC-5.1, AC-5.3 to AC-5.7). The task page's
// "Renewed until?" calls recordRenewal; the document's "Create the renewal
// task again" calls recreateRenewal.

const fixtures = new Fixtures();
type MoneyMember = TestMember & { categories: Record<string, string> };
let dana: MoneyMember;
let yoni: TestMember;
const ZONE = "Asia/Jerusalem";
const today = () => todayIn(ZONE);

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

/** A document of Dana's house inside its window, so saving it makes its renewal task. */
async function renewing(name: string, expiresIn = 20, extra: Record<string, unknown> = {}) {
  const id = await as(dana, (tx) =>
    createDocument(tx, {
      name,
      type: "insurance",
      expiresOn: addDays(today(), expiresIn),
      leadDays: 30,
      ...extra,
    }),
  );
  const document = await stateOf(id);
  return { id, taskId: document.renewal_task_id!, expiresOn: document.expires_on };
}

type DocumentRow = {
  expires_on: string;
  renewal_for: string | null;
  renewal_task_id: string | null;
};
async function stateOf(id: string): Promise<DocumentRow> {
  const { rows } = await sql<DocumentRow>`
    select expires_on::text as expires_on, renewal_for::text as renewal_for, renewal_task_id
    from documents.documents where id = ${id}`.execute(fixtures.db);
  return rows[0]!;
}

async function tasksOf(documentId: string) {
  const { rows } = await sql<{ id: string; status: string; due_on: string; deleted: boolean }>`
    select id, status, due_on::text as due_on, deleted_at is not null as deleted
    from tasks.tasks where renewal_document_id = ${documentId} order by created_at`.execute(
    fixtures.db,
  );
  return rows;
}

const done = (member: TestMember, taskId: string) =>
  as(member, (tx) => markDone(tx, taskId, { seenStatus: "open" }));

/** The document's error code, or null when the step worked. */
async function refusal(step: Promise<unknown>): Promise<string | null> {
  try {
    await step;
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? String(error);
  }
}

beforeAll(async () => {
  requireSupabaseApi();
  dana = await fixtures.moneyHouse("Renewed house");
  yoni = await fixtures.memberWithLogin(dana.houseId, "adult", "Yoni");
});

afterAll(() => fixtures.cleanUp());

describe("Renewed until? (research R9)", () => {
  it("010 AC-5.1 a renewal task's page knows its document, and the new date is saved; the next task comes with the new window", async () => {
    const { id, taskId, expiresOn } = await renewing("Home insurance");
    expect(await as(dana, (tx) => getRenewalForTask(tx, taskId))).toEqual({
      documentId: id,
      expiresOn,
      isLinkedToBill: false,
    });

    await done(dana, taskId);
    const renewedUntil = addDays(expiresOn, 365);
    await as(dana, (tx) => recordRenewal(tx, id, renewedUntil));
    expect(await stateOf(id)).toMatchObject({ expires_on: renewedUntil, renewal_task_id: taskId });
    // A year away: its window hasn't started, so no new task yet.
    expect((await tasksOf(id)).map((task) => task.status)).toEqual(["done"]);
  });

  it("010 AC-5.1 a new date on or before the current one is refused, and a task that isn't a renewal has none", async () => {
    const { id, taskId, expiresOn } = await renewing("Car insurance");
    await done(dana, taskId);
    expect(await refusal(as(dana, (tx) => recordRenewal(tx, id, expiresOn)))).toBe(
      "date-not-later",
    );
    expect(await refusal(as(dana, (tx) => recordRenewal(tx, id, addDays(expiresOn, -1))))).toBe(
      "date-not-later",
    );
    expect(await stateOf(id)).toMatchObject({ expires_on: expiresOn });
    expect(
      await as(dana, (tx) => getRenewalForTask(tx, "00000000-0000-4000-8000-000000000000")),
    ).toBeNull();
  });

  it("010 AC-5.2 a document with a live bill says so to the task page, so the cost isn't asked", async () => {
    const billId = await as(dana, (tx) =>
      createBill(tx, {
        name: "Insurance bill",
        amount: "120",
        categoryId: dana.categories.housing,
        frequency: "monthly",
        firstDueOn: today(),
        isFixed: true,
      }),
    );
    const { id, taskId } = await renewing("Billed insurance", 20, { recurringExpenseId: billId });
    expect(await as(dana, (tx) => getRenewalForTask(tx, taskId))).toMatchObject({
      documentId: id,
      isLinkedToBill: true,
    });
  });

  it("010 AC-5.3 done with Skip, the document waits for its new date and no new task is made for the old one", async () => {
    const { id, taskId, expiresOn } = await renewing("Skipped insurance");
    await done(dana, taskId);
    // Saving the document again (a note) doesn't make a second task.
    const document = await as(dana, (tx) => getDocument(tx, id));
    await as(dana, (tx) =>
      updateDocument(tx, id, {
        name: "Skipped insurance",
        type: "insurance",
        expiresOn,
        leadDays: 30,
        notes: "Paid at the agent",
        seenUpdatedAt: document!.updatedAt.toISOString(),
      }),
    );
    expect(await stateOf(id)).toMatchObject({ expires_on: expiresOn, renewal_for: expiresOn });
    expect((await tasksOf(id)).map((task) => task.status)).toEqual(["done"]);

    // Entered later, from the document: a date already inside its window makes the next task.
    await as(dana, (tx) => recordRenewal(tx, id, addDays(expiresOn, 10)));
    expect((await tasksOf(id)).map((task) => task.status)).toEqual(["done", "open"]);
  });

  it("010 AC-5.4 changing the expiry date directly past the window marks the open task done by that adult, without a cost question", async () => {
    const { id, taskId } = await renewing("Direct insurance");
    const document = await as(yoni, (tx) => getDocument(tx, id));
    const later = addDays(today(), 400);
    await as(yoni, (tx) =>
      updateDocument(tx, id, {
        name: "Direct insurance",
        type: "insurance",
        expiresOn: later,
        leadDays: 30,
        seenUpdatedAt: document!.updatedAt.toISOString(),
      }),
    );
    const { rows } = await sql<{ status: string; done_by: string | null; due_on: string }>`
      select status, done_by, due_on::text as due_on from tasks.tasks where id = ${taskId}`.execute(
      fixtures.db,
    );
    expect(rows[0]).toMatchObject({ status: "done", done_by: yoni.memberId });
    expect(await stateOf(id)).toMatchObject({ expires_on: later });
    expect(await tasksOf(id)).toHaveLength(1);
    // "Did this cost anything?" is asked only by the task page, after its own Mark done.
  });

  it("moving the date earlier, with a shorter lead time, is a correction: the open task stays open", async () => {
    const { id, taskId, expiresOn } = await renewing("Corrected insurance");
    const document = await as(dana, (tx) => getDocument(tx, id));
    await as(dana, (tx) =>
      updateDocument(tx, id, {
        name: "Corrected insurance",
        type: "insurance",
        expiresOn: addDays(expiresOn, -1),
        leadDays: 7,
        seenUpdatedAt: document!.updatedAt.toISOString(),
      }),
    );
    expect(await tasksOf(id)).toEqual([expect.objectContaining({ id: taskId, status: "open" })]);
  });

  it("010 AC-5.5 Not done after all puts the task back, and the date entered stays", async () => {
    const { id, taskId, expiresOn } = await renewing("Undone insurance");
    await done(dana, taskId);
    const renewedUntil = addDays(expiresOn, 365);
    await as(dana, (tx) => recordRenewal(tx, id, renewedUntil));
    await as(dana, (tx) => undoDone(tx, taskId));
    expect((await tasksOf(id))[0]).toMatchObject({ status: "open" });
    expect(await stateOf(id)).toMatchObject({ expires_on: renewedUntil });
  });

  it("010 AC-5.6 a cancelled or deleted renewal makes no new task on its own; Create the renewal task again makes one", async () => {
    const cancelled = await renewing("Cancelled insurance");
    await as(dana, (tx) => cancelTask(tx, cancelled.taskId, { seenStatus: "open" }));
    const document = await as(dana, (tx) => getDocument(tx, cancelled.id));
    await as(dana, (tx) =>
      updateDocument(tx, cancelled.id, {
        name: "Cancelled insurance",
        type: "insurance",
        expiresOn: cancelled.expiresOn,
        leadDays: 30,
        notes: "Still cancelled",
        seenUpdatedAt: document!.updatedAt.toISOString(),
      }),
    );
    expect((await tasksOf(cancelled.id)).map((task) => task.status)).toEqual(["cancelled"]);
    await as(dana, (tx) => recreateRenewal(tx, cancelled.id));
    expect((await tasksOf(cancelled.id)).map((task) => task.status)).toEqual(["cancelled", "open"]);
    // With its task open again, it isn't made a third time.
    expect(await refusal(as(dana, (tx) => recreateRenewal(tx, cancelled.id)))).toBe("changed");

    const deleted = await renewing("Deleted insurance");
    await as(dana, (tx) => deleteTask(tx, deleted.taskId));
    await as(dana, (tx) => recreateRenewal(tx, deleted.id));
    const tasks = await tasksOf(deleted.id);
    expect(tasks.map((task) => [task.status, task.deleted])).toEqual([
      ["open", true],
      ["open", false],
    ]);
  });

  it("010 AC-5.7 Done from a renewal's reminder finishes the task without asking for the date; the document then waits for it", async () => {
    const { id, taskId, expiresOn } = await renewing("Reminder insurance");
    await as(dana, (tx) => takeTask(tx, taskId));
    const reminderId = await withSystemTransaction(async (tx) => {
      await enqueue(tx, {
        houseId: dana.houseId,
        recipients: [dana.memberId],
        actorMemberId: null,
        type: "task_reminder",
        params: { title: "Reminder insurance", at: new Date().toISOString() },
        link: `/tasks/${taskId}`,
        subject: { type: "task", id: taskId },
        actions: ["done"],
      });
      const { rows } = await sql<{ id: string }>`
        select id from notifications.queue where subject_id = ${taskId}
        and type = 'task_reminder' and member_id = ${dana.memberId}`.execute(tx);
      return rows[0]!.id;
    }, fixtures.db);
    expect(
      await runAction(dana.user, dana.memberId, reminderId, "done", fixtures.db),
    ).toMatchObject({ status: "done", action: "done" });
    expect((await tasksOf(id))[0]).toMatchObject({ status: "done" });
    expect(await stateOf(id)).toMatchObject({ expires_on: expiresOn, renewal_for: expiresOn });
  });

  it("two adults entering a new date at once: one is saved, the other is refused as not later", async () => {
    const { id, taskId, expiresOn } = await renewing("Twice insurance");
    await done(dana, taskId);
    const first = addDays(expiresOn, 365);
    const results = await Promise.all([
      refusal(as(dana, (tx) => recordRenewal(tx, id, first))),
      refusal(as(yoni, (tx) => recordRenewal(tx, id, first))),
    ]);
    expect(results.sort()).toEqual(["date-not-later", null].sort());
    expect(await stateOf(id)).toMatchObject({ expires_on: first });
  });
});
