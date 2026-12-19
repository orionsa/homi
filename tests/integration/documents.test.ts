import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withSystemTransaction, withUserTransaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import { ensureRenewal } from "@/modules/documents/commands/renewals";
import {
  createDocument,
  deleteDocument,
  restoreDocument,
  updateDocument,
  type DocumentErrorCode,
} from "@/modules/documents";
import { createBill, deleteBill, getBillLinks } from "@/modules/finance";
import { addDays, getRenewalTasks, markDone } from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 010, T005: the documents commands and the renewal task they create
// (contracts/documents-module.md; research R2, R3). The renewals module test
// is ensureRenewal's own: the job (T015) calls it with no actor.

const fixtures = new Fixtures();
let dana: TestMember & { categories: Record<string, string> };
let yoni: TestMember;
let other: TestMember;
let kid: string;
const ZONE = "Asia/Jerusalem";

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

const today = () => todayIn(ZONE);

type DocumentRow = {
  house_id: string;
  name: string;
  type: string;
  member_id: string | null;
  car_label: string | null;
  expires_on: string;
  lead_days: number;
  notes: string | null;
  recurring_expense_id: string | null;
  renewal_task_id: string | null;
  renewal_for: string | null;
  file_path: string | null;
  updated_at: Date;
  deleted_at: Date | null;
};

async function documentRow(id: string): Promise<DocumentRow> {
  const { rows } = await sql<DocumentRow>`
    select house_id, name, type, member_id, car_label, expires_on::text as expires_on, lead_days,
           notes, recurring_expense_id, renewal_task_id, renewal_for::text as renewal_for,
           file_path, updated_at, deleted_at
    from documents.documents where id = ${id}`.execute(fixtures.db);
  return rows[0]!;
}

type TaskRow = {
  id: string;
  title: string;
  status: string;
  due_on: string;
  renewal_kind: string;
  created_by: string | null;
  deleted_at: Date | null;
};

/** Every renewal task of a document, oldest first. */
async function tasksOf(documentId: string): Promise<TaskRow[]> {
  const { rows } = await sql<TaskRow>`
    select id, title, status, due_on::text as due_on, renewal_kind, created_by, deleted_at
    from tasks.tasks where renewal_document_id = ${documentId} order by created_at`.execute(
    fixtures.db,
  );
  return rows;
}

async function forWhomOf(taskId: string): Promise<string[]> {
  const { rows } = await sql<{ member_id: string }>`
    select member_id from tasks.task_for_whom where task_id = ${taskId}`.execute(fixtures.db);
  return rows.map((row) => row.member_id);
}

/** A document of Dana's house, saved as Dana; expiring in `days` unless given. */
function newDocument(input: Record<string, unknown> = {}, by: TestMember = dana) {
  return as(by, (tx) =>
    createDocument(tx, {
      name: `Doc ${randomUUID().slice(0, 6)}`,
      type: "insurance",
      expiresOn: addDays(today(), 200),
      ...input,
    }),
  );
}

/** The form as it would come back: every field, as the row has it, with the change. */
async function edit(id: string, change: Record<string, unknown>, by: TestMember = dana) {
  const row = await documentRow(id);
  return as(by, (tx) =>
    updateDocument(tx, id, {
      name: row.name,
      type: row.type,
      expiresOn: row.expires_on,
      memberId: row.member_id,
      carLabel: row.car_label,
      notes: row.notes,
      leadDays: row.lead_days,
      recurringExpenseId: row.recurring_expense_id,
      seenUpdatedAt: row.updated_at.toISOString(),
      ...change,
    }),
  );
}

async function refusal(step: Promise<unknown>): Promise<DocumentErrorCode | string> {
  try {
    await step;
  } catch (error) {
    return (error as { code?: string }).code ?? String(error);
  }
  throw new Error("Expected a refusal");
}

function newBill(extra: Record<string, unknown> = {}) {
  return as(dana, (tx) =>
    createBill(tx, {
      name: `Bill ${randomUUID().slice(0, 6)}`,
      amount: 12000,
      categoryId: dana.categories.bills!,
      frequency: "monthly",
      firstDueOn: addDays(today(), 3),
      isFixed: true,
      ...extra,
    }),
  );
}

beforeAll(async () => {
  requireSupabaseApi();
  dana = await fixtures.moneyHouse("Documents house");
  yoni = await fixtures.memberWithLogin(dana.houseId, "adult", "Yoni");
  kid = await fixtures.kidIn(dana.houseId, "Noam");
  other = await fixtures.houseWithMember("Other documents house");
});

afterAll(() => fixtures.cleanUp());

describe("createDocument", () => {
  it("010 AC-1.1 a document with a name, type and expiry date is saved for the caller's house", async () => {
    const expiresOn = addDays(today(), 200);
    const id = await newDocument({
      name: "Home insurance",
      type: "insurance",
      expiresOn,
      notes: "Policy with the green folder",
    });
    const row = await documentRow(id);
    expect(row).toMatchObject({
      house_id: dana.houseId,
      name: "Home insurance",
      type: "insurance",
      expires_on: expiresOn,
      notes: "Policy with the green folder",
      member_id: null,
      car_label: null,
      file_path: null,
      deleted_at: null,
    });
    // The house comes from the caller, never the input.
    const theirs = await newDocument({ houseId: dana.houseId }, other);
    expect((await documentRow(theirs)).house_id).toBe(other.houseId);
  });

  it("010 AC-1.1 a document without a name, type or a real date is refused as invalid", async () => {
    expect(await refusal(newDocument({ name: "  " }))).toBe("invalid");
    expect(await refusal(newDocument({ type: "boat" }))).toBe("invalid");
    expect(await refusal(newDocument({ expiresOn: "2027-02-30" }))).toBe("invalid");
  });

  it("010 AC-1.3 a kid can own a document, and a member of another house can't", async () => {
    const forKid = await newDocument({ type: "passport", memberId: kid });
    expect((await documentRow(forKid)).member_id).toBe(kid);
    expect(await refusal(newDocument({ memberId: other.memberId }))).toBe("not-found");
    const car = await newDocument({ type: "insurance", carLabel: "Blue Mazda" });
    expect((await documentRow(car)).car_label).toBe("Blue Mazda");
    expect(await refusal(newDocument({ memberId: kid, carLabel: "Blue Mazda" }))).toBe("invalid");
  });

  it("010 AC-1.7 a document can be linked to a live bill and not to an ended or deleted one", async () => {
    const live = await newBill();
    const linked = await newDocument({ recurringExpenseId: live });
    expect((await documentRow(linked)).recurring_expense_id).toBe(live);

    const ended = await newBill({
      firstDueOn: addDays(today(), -90),
      endsOn: addDays(today(), -30),
    });
    expect(await refusal(newDocument({ recurringExpenseId: ended }))).toBe("bill-not-found");

    const deleted = await newBill();
    await as(dana, (tx) => deleteBill(tx, deleted));
    expect(await refusal(newDocument({ recurringExpenseId: deleted }))).toBe("bill-not-found");

    const theirs = await as(other, async () => randomUUID());
    expect(await refusal(newDocument({ recurringExpenseId: theirs }))).toBe("bill-not-found");
  });

  it("010 AC-1.8 a document's lead time is saved, 30 when not given", async () => {
    expect((await documentRow(await newDocument())).lead_days).toBe(30);
    expect((await documentRow(await newDocument({ leadDays: 60 }))).lead_days).toBe(60);
    expect((await documentRow(await newDocument({ leadDays: "" }))).lead_days).toBe(30);
    expect(await refusal(newDocument({ leadDays: 0 }))).toBe("invalid");
    expect(await refusal(newDocument({ leadDays: 181 }))).toBe("invalid");
  });

  it("010 AC-1.9 a document expiring yesterday is saved and gets its renewal task at once", async () => {
    const yesterday = addDays(today(), -1);
    const id = await newDocument({ name: "Old passport", type: "passport", expiresOn: yesterday });
    const tasks = await tasksOf(id);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ status: "open", due_on: yesterday, title: "Old passport" });
    const row = await documentRow(id);
    expect(row.renewal_task_id).toBe(tasks[0]!.id);
    expect(row.renewal_for).toBe(yesterday);
  });
});

describe("renewal tasks", () => {
  it("010 AC-4.2 a document saved inside its window gets one renewal task due on its expiry date; one saved before it gets none", async () => {
    const inside = addDays(today(), 30);
    const id = await newDocument({
      name: "Car test",
      type: "car_test",
      expiresOn: inside,
      memberId: kid,
    });
    const [task, ...more] = await tasksOf(id);
    expect(more).toEqual([]);
    expect(task).toMatchObject({
      status: "open",
      due_on: inside,
      title: "Car test",
      renewal_kind: "car_test",
      created_by: dana.memberId,
    });
    expect(await forWhomOf(task!.id)).toEqual([kid]);

    const before = await newDocument({ expiresOn: addDays(today(), 31) });
    expect(await tasksOf(before)).toEqual([]);
    expect((await documentRow(before)).renewal_for).toBeNull();
  });

  it("010 AC-4.2 an expiry date moved earlier into the window creates the task at once", async () => {
    const id = await newDocument({ expiresOn: addDays(today(), 100) });
    expect(await tasksOf(id)).toEqual([]);
    await edit(id, { expiresOn: addDays(today(), 10) });
    const tasks = await tasksOf(id);
    expect(tasks.map((task) => task.due_on)).toEqual([addDays(today(), 10)]);
  });

  it("010 AC-4.2 a longer lead time creates the task at once, and a shorter one leaves an open task alone", async () => {
    const id = await newDocument({ expiresOn: addDays(today(), 50) });
    await edit(id, { leadDays: 60 });
    expect(await tasksOf(id)).toHaveLength(1);
    await edit(id, { leadDays: 7 });
    const tasks = await tasksOf(id);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]!.status).toBe("open");
  });

  it("010 AC-4.2 the document's type sets the renewal task's kind", async () => {
    const soon = addDays(today(), 5);
    const warranty = await newDocument({ type: "warranty", expiresOn: soon });
    const licence = await newDocument({ type: "licence", expiresOn: soon });
    expect((await tasksOf(warranty))[0]!.renewal_kind).toBe("warranty");
    expect((await tasksOf(licence))[0]!.renewal_kind).toBe("renew");
  });

  it("010 AC-4.3 two saves at once create one renewal task", async () => {
    const id = await newDocument({ expiresOn: addDays(today(), 100) });
    // Put it inside its window without the save's own ensureRenewal.
    await sql`update documents.documents set lead_days = 120 where id = ${id}`.execute(fixtures.db);
    const house = { id: dana.houseId, timeZone: ZONE };
    const made = await Promise.all([
      withSystemTransaction((tx) => ensureRenewal(tx, house, id, null), fixtures.db),
      withSystemTransaction((tx) => ensureRenewal(tx, house, id, null), fixtures.db),
    ]);
    expect(made.filter((taskId) => taskId !== null)).toHaveLength(1);
    expect(await tasksOf(id)).toHaveLength(1);
    // From the job, Homi created it.
    expect((await tasksOf(id))[0]!.created_by).toBeNull();
  });

  it("010 AC-4.3 two people saving the same form at once: one is saved, the other is told it changed", async () => {
    const id = await newDocument({ expiresOn: addDays(today(), 100) });
    const results = await Promise.allSettled([
      edit(id, { leadDays: 120 }, dana),
      edit(id, { leadDays: 110 }, yoni),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected");
    expect((rejected as PromiseRejectedResult).reason.code).toBe("changed");
    expect(await tasksOf(id)).toHaveLength(1);
  });

  it("010 AC-4.3 running ensureRenewal again creates nothing", async () => {
    const id = await newDocument({ expiresOn: addDays(today(), 3) });
    const house = { id: dana.houseId, timeZone: ZONE };
    expect(
      await withSystemTransaction((tx) => ensureRenewal(tx, house, id, null), fixtures.db),
    ).toBeNull();
    expect(await tasksOf(id)).toHaveLength(1);
  });

  it("010 AC-4.6 changing the expiry date inside the window moves the open task's due date", async () => {
    const id = await newDocument({ expiresOn: addDays(today(), 20) });
    const [task] = await tasksOf(id);
    await edit(id, { expiresOn: addDays(today(), 25) });
    const tasks = await tasksOf(id);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ id: task!.id, due_on: addDays(today(), 25) });
    expect((await documentRow(id)).renewal_for).toBe(addDays(today(), 25));
  });

  it("010 AC-4.6 renaming the document renames its open task, and a new owner is who it's for", async () => {
    const id = await newDocument({
      name: "Passport",
      type: "passport",
      expiresOn: addDays(today(), 20),
    });
    const [task] = await tasksOf(id);
    await edit(id, { name: "Noam's passport", memberId: kid });
    expect((await tasksOf(id))[0]!.title).toBe("Noam's passport");
    expect(await forWhomOf(task!.id)).toEqual([kid]);
  });

  it("010 AC-4.6 a done renewal task isn't changed by a later save", async () => {
    const id = await newDocument({
      name: "Licence",
      type: "licence",
      expiresOn: addDays(today(), 20),
    });
    const [task] = await tasksOf(id);
    await as(dana, (tx) => markDone(tx, task!.id, { seenStatus: "open" }));
    await edit(id, { name: "Driving licence" });
    expect((await tasksOf(id))[0]).toMatchObject({ status: "done", title: "Licence" });
  });
  it("010 AC-4.6 changing the document's type changes its open task's kind", async () => {
    const id = await newDocument({ type: "insurance", expiresOn: addDays(today(), 20) });
    await edit(id, { type: "car_test" });
    expect((await tasksOf(id))[0]!.renewal_kind).toBe("car_test");
  });

  it("010 AC-4.6 a change to the notes only leaves the open task as someone changed it", async () => {
    const id = await newDocument({ name: "Insurance", expiresOn: addDays(today(), 20) });
    const [task] = await tasksOf(id);
    await sql`update tasks.tasks set title = 'Call the agent' where id = ${task!.id}`.execute(
      fixtures.db,
    );
    await edit(id, { notes: "New agent" });
    expect((await tasksOf(id))[0]!.title).toBe("Call the agent");
  });

  it("010 AC-4.2 a new date inside the window after the renewal was done gets its own task", async () => {
    const id = await newDocument({
      name: "Licence",
      type: "licence",
      expiresOn: addDays(today(), 20),
    });
    const [task] = await tasksOf(id);
    await as(dana, (tx) => markDone(tx, task!.id, { seenStatus: "open" }));
    await edit(id, { expiresOn: addDays(today(), 25) });
    const tasks = await tasksOf(id);
    expect(tasks.map((t) => [t.status, t.due_on])).toEqual([
      ["done", addDays(today(), 20)],
      ["open", addDays(today(), 25)],
    ]);
    expect((await documentRow(id)).renewal_for).toBe(addDays(today(), 25));
  });
});

describe("updateDocument", () => {
  it("010 AC-6.1 a change is saved and refused as changed when someone saved in between", async () => {
    const id = await newDocument({ name: "Warranty", type: "warranty" });
    const seen = (await documentRow(id)).updated_at.toISOString();
    await edit(id, { name: "Fridge warranty", notes: "Receipt in the drawer" });
    expect(await documentRow(id)).toMatchObject({
      name: "Fridge warranty",
      notes: "Receipt in the drawer",
    });
    const stale = as(yoni, (tx) =>
      updateDocument(tx, id, {
        name: "Oven warranty",
        type: "warranty",
        expiresOn: addDays(today(), 200),
        seenUpdatedAt: seen,
      }),
    );
    expect(await refusal(stale)).toBe("changed");
    expect((await documentRow(id)).name).toBe("Fridge warranty");
  });

  it("010 AC-6.1 another house's document is not found, and a member of another house can't be chosen", async () => {
    const id = await newDocument();
    expect(await refusal(edit(id, { name: "Mine now" }, other))).toBe("not-found");
    expect(await refusal(edit(id, { memberId: other.memberId }))).toBe("not-found");
  });

  it("010 AC-6.1 changing a document to an ID type clears its file", async () => {
    const id = await newDocument({ type: "other" });
    await sql`update documents.documents
              set file_path = house_id::text || '/documents/' || id::text || '/a.pdf',
                  file_name = 'a.pdf', file_size = 10
              where id = ${id}`.execute(fixtures.db);
    await edit(id, { type: "id_card" });
    expect(await documentRow(id)).toMatchObject({ type: "id_card", file_path: null });
  });
});

describe("deleteDocument and restoreDocument", () => {
  it("010 AC-6.2 deleting a document cancels its open renewal task in the same change", async () => {
    const id = await newDocument({ expiresOn: addDays(today(), 10) });
    const [task] = await tasksOf(id);
    await as(yoni, (tx) => deleteDocument(tx, id));
    expect((await documentRow(id)).deleted_at).not.toBeNull();
    expect((await tasksOf(id))[0]).toMatchObject({ id: task!.id, status: "cancelled" });
    // A deleted document can't be changed or deleted again.
    expect(await refusal(edit(id, { name: "Back" }))).toBe("not-found");
    expect(await refusal(as(dana, (tx) => deleteDocument(tx, id)))).toBe("not-found");
  });

  it("010 AC-6.2 when the change fails after the delete, neither the delete nor the cancel is kept", async () => {
    const id = await newDocument({ expiresOn: addDays(today(), 10) });
    const failing = as(dana, async (tx) => {
      await deleteDocument(tx, id);
      throw new Error("later step failed");
    });
    await expect(failing).rejects.toThrow("later step failed");
    expect((await documentRow(id)).deleted_at).toBeNull();
    expect((await tasksOf(id))[0]!.status).toBe("open");
  });

  it("010 AC-6.3 restoring a document inside its window creates a new renewal task", async () => {
    const id = await newDocument({ expiresOn: addDays(today(), 10) });
    const [first] = await tasksOf(id);
    await as(dana, (tx) => deleteDocument(tx, id));
    await as(dana, (tx) => restoreDocument(tx, id));
    const tasks = await tasksOf(id);
    expect(tasks).toHaveLength(2);
    expect(tasks[0]).toMatchObject({ id: first!.id, status: "cancelled" });
    expect(tasks[1]).toMatchObject({ status: "open", due_on: addDays(today(), 10) });
    expect(await documentRow(id)).toMatchObject({
      deleted_at: null,
      renewal_task_id: tasks[1]!.id,
    });
    // A live document can't be restored.
    expect(await refusal(as(dana, (tx) => restoreDocument(tx, id)))).toBe("not-found");
  });

  it("010 AC-6.3 restoring a document before its window creates no task", async () => {
    const id = await newDocument({ expiresOn: addDays(today(), 100) });
    await as(dana, (tx) => deleteDocument(tx, id));
    await as(dana, (tx) => restoreDocument(tx, id));
    expect(await tasksOf(id)).toEqual([]);
  });
});

describe("finance getBillLinks", () => {
  it("010 AC-1.7 bill links give each bill's name, amount and whether it's live", async () => {
    const fixed = await newBill({ name: "Electricity", amount: 30000 });
    const variable = await newBill({ name: "Water", amount: 9000, isFixed: false });
    const ended = await newBill({
      firstDueOn: addDays(today(), -90),
      endsOn: addDays(today(), -30),
    });
    const deleted = await newBill();
    await as(dana, (tx) => deleteBill(tx, deleted));
    const missing = randomUUID();
    const links = await as(dana, (tx) =>
      getBillLinks(tx, [fixed, variable, ended, deleted, missing]),
    );
    expect(links.get(fixed)).toEqual({
      id: fixed,
      name: "Electricity",
      amount: 30000,
      isFixed: true,
      live: true,
    });
    expect(links.get(variable)).toMatchObject({ amount: 9000, isFixed: false, live: true });
    expect(links.get(ended)!.live).toBe(false);
    expect(links.get(deleted)!.live).toBe(false);
    expect(links.has(missing)).toBe(false);
    // Another house's bills aren't there.
    expect((await as(other, (tx) => getBillLinks(tx, [fixed]))).size).toBe(0);
    expect((await as(dana, (tx) => getBillLinks(tx, []))).size).toBe(0);
  });
});

// The renewal task's state is read through tasks (T002); this only makes sure
// the id the document keeps is the house's renewal task.
it("010 AC-4.2 the document's renewal task is one of the house's renewal tasks", async () => {
  const id = await newDocument({ expiresOn: addDays(today(), 1) });
  const { renewal_task_id: taskId } = await documentRow(id);
  const states = await as(dana, (tx) => getRenewalTasks(tx, dana.houseId, [taskId!]));
  expect(states.get(taskId!)?.status).toBe("open");
});
