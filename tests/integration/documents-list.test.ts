import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import {
  createDocument,
  deleteDocument,
  getDocument,
  listCarLabels,
  listDeletedDocuments,
  listDocuments,
  listForBill,
  listUpcomingRenewals,
  updateDocument,
} from "@/modules/documents";
import { createBill, deleteBill, restoreBill } from "@/modules/finance";
import { removeMember } from "@/modules/identity";
import { addDays, markDone, releaseMemberTasks, takeTask } from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 010, T006: the documents queries (contracts/documents-module.md,
// Queries; research R12). Each test uses its own house, so the lists hold
// only what the test made.

const fixtures = new Fixtures();
let other: TestMember;
const ZONE = "Asia/Jerusalem";

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

const today = () => todayIn(ZONE);
const inDays = (days: number) => addDays(today(), days);

type House = TestMember & { categories: Record<string, string> };

async function newHouse(): Promise<House> {
  return fixtures.moneyHouse(`List house ${randomUUID().slice(0, 6)}`);
}

function newDocument(by: TestMember, input: Record<string, unknown>) {
  return as(by, (tx) =>
    createDocument(tx, {
      name: `Doc ${randomUUID().slice(0, 6)}`,
      type: "insurance",
      expiresOn: inDays(200),
      ...input,
    }),
  );
}

function newBill(house: House) {
  return as(house, (tx) =>
    createBill(tx, {
      name: `Bill ${randomUUID().slice(0, 6)}`,
      amount: 25000,
      categoryId: house.categories.bills!,
      frequency: "yearly",
      firstDueOn: inDays(10),
      isFixed: true,
    }),
  );
}

beforeAll(async () => {
  requireSupabaseApi();
  other = await fixtures.houseWithMember("Other list house");
});

afterAll(() => fixtures.cleanUp());

describe("listDocuments", () => {
  it("010 AC-3.1 documents come grouped renew soon, later and expired, soonest first, expired most recent first", async () => {
    const house = await newHouse();
    const names = {
      soonest: inDays(0),
      soon: inDays(20),
      laterFar: inDays(300),
      later: inDays(40),
      expiredLongAgo: inDays(-100),
      expiredYesterday: inDays(-1),
    };
    for (const [name, expiresOn] of Object.entries(names)) {
      await newDocument(house, { name, expiresOn });
    }
    await newDocument(other, { name: "Other house's", expiresOn: inDays(5) });
    const list = await as(house, (tx) => listDocuments(tx));
    expect(list.map((row) => [row.name, row.group])).toEqual([
      ["soonest", "renew_soon"],
      ["soon", "renew_soon"],
      ["later", "later"],
      ["laterFar", "later"],
      ["expiredYesterday", "expired"],
      ["expiredLongAgo", "expired"],
    ]);
  });

  it("010 AC-3.1 a deleted document isn't in the list but in deleted documents", async () => {
    const house = await newHouse();
    const kept = await newDocument(house, { name: "Kept" });
    const gone = await newDocument(house, { name: "Gone", memberId: house.memberId });
    await as(house, (tx) => deleteDocument(tx, gone));
    expect((await as(house, (tx) => listDocuments(tx))).map((row) => row.id)).toEqual([kept]);
    const deleted = await as(house, (tx) => listDeletedDocuments(tx));
    expect(deleted).toHaveLength(1);
    expect(deleted[0]).toMatchObject({ id: gone, name: "Gone", type: "insurance" });
    expect(deleted[0]!.owner).toMatchObject({ kind: "member", id: house.memberId });
    expect(deleted[0]!.deletedAt).toBeInstanceOf(Date);
    expect(await as(other, (tx) => listDeletedDocuments(tx))).toEqual([]);
  });

  it("010 AC-3.2 each row has its owner, days to expiry and who has its renewal", async () => {
    const house = await newHouse();
    const kid = await fixtures.kidIn(house.houseId, "Noam");
    const yoni = await fixtures.memberWithLogin(house.houseId, "adult", "Yoni");
    const passport = await newDocument(house, {
      name: "Passport",
      type: "passport",
      expiresOn: inDays(12),
      memberId: kid,
    });
    const car = await newDocument(house, {
      name: "Car test",
      type: "car_test",
      expiresOn: inDays(-3),
      carLabel: "Mazda 3",
    });
    const homeOnly = await newDocument(house, { name: "Home", expiresOn: inDays(90) });
    const { taskId: passportTask } = await as(house, (tx) => getDocument(tx, passport));
    await as(yoni, (tx) => takeTask(tx, passportTask!));

    const rows = new Map((await as(house, (tx) => listDocuments(tx))).map((row) => [row.id, row]));
    expect(rows.get(passport)).toMatchObject({
      name: "Passport",
      type: "passport",
      daysToExpiry: 12,
      state: "open",
      group: "renew_soon",
      hasFile: false,
      owner: { kind: "member", id: kid, name: "Noam", former: false },
      assignee: { id: yoni.memberId, name: "Yoni" },
    });
    expect(typeof (rows.get(passport)!.owner as { color: number }).color).toBe("number");
    expect(rows.get(car)).toMatchObject({
      daysToExpiry: -3,
      state: "open",
      group: "expired",
      owner: { kind: "car", label: "Mazda 3" },
      assignee: null,
    });
    expect(rows.get(car)!.taskId).not.toBeNull();
    expect(rows.get(homeOnly)).toMatchObject({
      daysToExpiry: 90,
      state: "later",
      owner: null,
      taskId: null,
      assignee: null,
    });
  });

  it("010 AC-3.2 a done renewal shows as waiting for the new date, with nobody on it", async () => {
    const house = await newHouse();
    const id = await newDocument(house, { expiresOn: inDays(5) });
    const { taskId } = await as(house, (tx) => getDocument(tx, id));
    await as(house, (tx) => markDone(tx, taskId!, { seenStatus: "open" }));
    const [row] = await as(house, (tx) => listDocuments(tx));
    expect(row).toMatchObject({ state: "waiting_for_date", assignee: null, taskId });
  });

  it("010 AC-3.3 filters by member, car and type combine", async () => {
    const house = await newHouse();
    const kid = await fixtures.kidIn(house.houseId, "Maya");
    const kidsPassport = await newDocument(house, { type: "passport", memberId: kid });
    const kidsWarranty = await newDocument(house, { type: "warranty", memberId: kid });
    const mazdaTest = await newDocument(house, { type: "car_test", carLabel: "Mazda" });
    const mazdaInsurance = await newDocument(house, { type: "insurance", carLabel: "Mazda" });
    const hondaTest = await newDocument(house, { type: "car_test", carLabel: "Honda" });
    const ids = async (filters: Record<string, unknown>) =>
      (await as(house, (tx) => listDocuments(tx, filters))).map((row) => row.id).sort();

    expect(await ids({ memberId: kid })).toEqual([kidsPassport, kidsWarranty].sort());
    expect(await ids({ carLabel: "Mazda" })).toEqual([mazdaTest, mazdaInsurance].sort());
    expect(await ids({ type: "car_test" })).toEqual([mazdaTest, hondaTest].sort());
    expect(await ids({ carLabel: "Mazda", type: "car_test" })).toEqual([mazdaTest]);
    expect(await ids({ memberId: kid, type: "passport" })).toEqual([kidsPassport]);
    expect(await ids({ memberId: kid, carLabel: "Mazda" })).toEqual([]);
    // Cleared: everything.
    expect(await ids({})).toHaveLength(5);
    await expect(as(house, (tx) => listDocuments(tx, { type: "boat" }))).rejects.toMatchObject({
      code: "invalid",
    });
  });
});

describe("listUpcomingRenewals", () => {
  it("010 AC-7.1 upcoming renewals are expired first, then soonest, and leave out done ones", async () => {
    const house = await newHouse();
    const names = {
      soon: inDays(20),
      today: inDays(0),
      expiredLongAgo: inDays(-100),
      expiredYesterday: inDays(-1),
      later: inDays(40),
      done: inDays(10),
      deleted: inDays(12),
    };
    const ids: Record<string, string> = {};
    for (const [name, expiresOn] of Object.entries(names)) {
      ids[name] = await newDocument(house, { name, expiresOn });
    }
    await newDocument(other, { name: "Other house's", expiresOn: inDays(5) });
    // Done without a new date: the document asks for it, Today doesn't.
    const { taskId } = await as(house, (tx) => getDocument(tx, ids.done));
    await as(house, (tx) => markDone(tx, taskId!, { seenStatus: "open" }));
    await as(house, (tx) => deleteDocument(tx, ids.deleted));
    // Someone has one: it stays, with who has it.
    const soon = await as(house, (tx) => getDocument(tx, ids.soon));
    await as(house, (tx) => takeTask(tx, soon.taskId!));

    const upcoming = await as(house, (tx) => listUpcomingRenewals(tx));
    expect(upcoming.map((row) => [row.name, row.group])).toEqual([
      ["expiredLongAgo", "expired"],
      ["expiredYesterday", "expired"],
      ["today", "renew_soon"],
      ["soon", "renew_soon"],
    ]);
    expect(upcoming.find((row) => row.name === "soon")?.assignee?.id).toBe(house.memberId);
    expect(upcoming.find((row) => row.name === "today")).toMatchObject({
      state: "open",
      assignee: null,
    });
  });
});

describe("getDocument", () => {
  it("010 AC-3.5 a document answers its fields, bill, current task and past renewals", async () => {
    const house = await newHouse();
    const bill = await newBill(house);
    const id = await newDocument(house, {
      name: "Car insurance",
      type: "insurance",
      expiresOn: inDays(15),
      carLabel: "Mazda 3",
      notes: "Agent: the one on Herzl street",
      leadDays: 45,
      recurringExpenseId: bill,
    });
    // An earlier renewal, done: as if it were last year's.
    await sql`
      update tasks.tasks set due_on = ${inDays(-350)} where renewal_document_id = ${id}`.execute(
      fixtures.db,
    );
    const first = await as(house, (tx) => getDocument(tx, id));
    await as(house, (tx) => markDone(tx, first.taskId!, { seenStatus: "open" }));
    await sql`update documents.documents set renewal_for = null where id = ${id}`.execute(
      fixtures.db,
    );
    // The next save makes this year's renewal task.
    const row = await as(house, (tx) => getDocument(tx, id));
    await as(house, (tx) =>
      updateDocument(tx, id, {
        name: row.name,
        type: row.type,
        expiresOn: row.expiresOn,
        carLabel: row.carLabel,
        notes: row.notes,
        leadDays: row.leadDays,
        recurringExpenseId: row.recurringExpenseId,
        seenUpdatedAt: row.updatedAt.toISOString(),
      }),
    );

    const document = await as(house, (tx) => getDocument(tx, id));
    expect(document).toMatchObject({
      id,
      name: "Car insurance",
      type: "insurance",
      expiresOn: inDays(15),
      carLabel: "Mazda 3",
      memberId: null,
      notes: "Agent: the one on Herzl street",
      leadDays: 45,
      recurringExpenseId: bill,
      bill: { id: bill, amount: 25000, isFixed: true, live: true },
      file: null,
      renewalFor: inDays(15),
      state: "open",
    });
    expect(document.task).toMatchObject({ id: document.taskId, status: "open", assignee: null });
    expect(document.taskId).not.toBe(first.taskId);
    expect(document.history).toHaveLength(1);
    expect(document.history[0]).toMatchObject({
      taskId: first.taskId,
      dueOn: inDays(-350),
      doneBy: { id: house.memberId },
    });
    expect(document.updatedAt).toBeInstanceOf(Date);
  });

  it("010 AC-3.5 a document's file is its path, name and size", async () => {
    const house = await newHouse();
    const id = await newDocument(house, { type: "warranty" });
    await sql`update documents.documents
              set file_path = house_id::text || '/documents/' || id::text || '/x.pdf',
                  file_name = 'Receipt.pdf', file_size = 2048
              where id = ${id}`.execute(fixtures.db);
    const document = await as(house, (tx) => getDocument(tx, id));
    expect(document.file).toEqual({
      path: `${house.houseId}/documents/${id}/x.pdf`,
      name: "Receipt.pdf",
      size: 2048,
    });
    expect(document.hasFile).toBe(true);
  });

  it("010 AC-3.5 a deleted document, or another house's, is not found", async () => {
    const house = await newHouse();
    const id = await newDocument(house, {});
    await expect(as(other, (tx) => getDocument(tx, id))).rejects.toMatchObject({
      code: "not-found",
    });
    await expect(as(house, (tx) => getDocument(tx, "not-an-id"))).rejects.toMatchObject({
      code: "not-found",
    });
    await as(house, (tx) => deleteDocument(tx, id));
    await expect(as(house, (tx) => getDocument(tx, id))).rejects.toMatchObject({
      code: "not-found",
    });
  });

  it("010 AC-6.5 an ended or deleted bill isn't shown on its document, and is again when restored", async () => {
    const house = await newHouse();
    const bill = await newBill(house);
    const id = await newDocument(house, { recurringExpenseId: bill });
    expect((await as(house, (tx) => getDocument(tx, id))).bill?.id).toBe(bill);
    expect(await as(house, (tx) => listForBill(tx, bill))).toEqual([
      { id, name: expect.any(String) },
    ]);

    await as(house, (tx) => deleteBill(tx, bill));
    const withoutBill = await as(house, (tx) => getDocument(tx, id));
    expect(withoutBill.bill).toBeNull();
    // The document is otherwise unchanged: it still points at the bill.
    expect(withoutBill.recurringExpenseId).toBe(bill);

    await as(house, (tx) => restoreBill(tx, bill));
    expect((await as(house, (tx) => getDocument(tx, id))).bill?.id).toBe(bill);

    // An ended bill: the same.
    await sql`update finance.recurring_expenses set ends_on = ${inDays(-400)},
                first_due_on = ${inDays(-500)} where id = ${bill}`.execute(fixtures.db);
    expect((await as(house, (tx) => getDocument(tx, id))).bill).toBeNull();
  });
});

describe("listCarLabels and listForBill", () => {
  it("010 AC-1.4 car suggestions are the house's car labels, once each", async () => {
    const house = await newHouse();
    await newDocument(house, { carLabel: "Mazda 3", type: "car_test" });
    await newDocument(house, { carLabel: "Mazda 3", type: "insurance" });
    await newDocument(house, { carLabel: "Fiat Panda" });
    const gone = await newDocument(house, { carLabel: "Old Volvo" });
    await as(house, (tx) => deleteDocument(tx, gone));
    await newDocument(other, { carLabel: "Their Tesla" });
    expect(await as(house, (tx) => listCarLabels(tx))).toEqual(["Fiat Panda", "Mazda 3"]);
  });

  it("010 AC-1.7 a bill's page lists its live documents, by name, in its own house only", async () => {
    const house = await newHouse();
    const bill = await newBill(house);
    const b = await newDocument(house, { name: "B policy", recurringExpenseId: bill });
    const a = await newDocument(house, { name: "A policy", recurringExpenseId: bill });
    const gone = await newDocument(house, { name: "C policy", recurringExpenseId: bill });
    await as(house, (tx) => deleteDocument(tx, gone));
    await newDocument(house, { name: "Unlinked" });
    expect(await as(house, (tx) => listForBill(tx, bill))).toEqual([
      { id: a, name: "A policy" },
      { id: b, name: "B policy" },
    ]);
    expect(await as(other, (tx) => listForBill(tx, bill))).toEqual([]);
  });
});

describe("a member who leaves", () => {
  it("010 AC-8.4 a removed member's document stays, as former member, and its open task follows spec 007's rules", async () => {
    const house = await newHouse();
    await sql`update identity.members set role = 'admin' where id = ${house.memberId}`.execute(
      fixtures.db,
    );
    const leaving = await fixtures.memberWithLogin(house.houseId, "adult", "Avi");
    const id = await newDocument(house, {
      name: "Avi's licence",
      type: "licence",
      expiresOn: inDays(10),
      memberId: leaving.memberId,
    });
    const { taskId } = await as(house, (tx) => getDocument(tx, id));
    await as(leaving, (tx) => takeTask(tx, taskId!));
    expect((await as(house, (tx) => getDocument(tx, id))).assignee?.id).toBe(leaving.memberId);

    // As the members page removes someone (spec 007, AC-10.3).
    await as(house, async (tx) => {
      await releaseMemberTasks(tx, leaving.memberId);
      await removeMember(tx, leaving.memberId);
    });

    const [row] = await as(house, (tx) => listDocuments(tx));
    expect(row).toMatchObject({
      id,
      owner: { kind: "member", id: leaving.memberId, name: "Avi", former: true },
      state: "open",
      assignee: null,
      taskId,
    });
    // Filtering by them still finds it.
    expect(
      (await as(house, (tx) => listDocuments(tx, { memberId: leaving.memberId }))).map(
        (document) => document.id,
      ),
    ).toEqual([id]);
  });
});
