import { randomUUID } from "node:crypto";

import { ZodError } from "zod";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import {
  createExpense,
  deleteExpense,
  getExpense,
  listExpensesBySource,
  updateExpense,
} from "@/modules/finance";
import { createTask, deleteTask, getTaskForExpense, markDone } from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 007, T014 (research R9): "Did this cost anything?". Money's form is
// prefilled from getTaskForExpense; saving passes the task to createExpense
// as a server-side argument; the task reads its expenses back from money.

const fixtures = new Fixtures();
type MoneyMember = TestMember & { categories: Record<string, string> };
let adult: MoneyMember;
let partner: TestMember;
let other: MoneyMember;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

/** A done task of the adult's house, assigned to the partner. */
async function doneTask(title = "Fix the sink"): Promise<string> {
  const id = await as(adult, (tx) => createTask(tx, { title, assigneeId: partner.memberId }));
  await as(partner, (tx) => markDone(tx, id, { seenStatus: "waiting" }));
  return id;
}

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.moneyHouse("Task money house");
  partner = await fixtures.memberWithLogin(adult.houseId, "adult", "Partner");
  other = await fixtures.moneyHouse("Other task money house");
});

afterAll(() => fixtures.cleanUp());

describe("getTaskForExpense (AC-8.2)", () => {
  it("gives the task's title and assignee for money's form", async () => {
    const id = await doneTask("Fix the sink");
    expect(await as(adult, (tx) => getTaskForExpense(tx, id))).toEqual({
      id,
      title: "Fix the sink",
      assigneeId: partner.memberId,
    });
  });

  it("ignores another house's task, a deleted one, an unknown id and nonsense", async () => {
    const id = await doneTask();
    expect(await as(other, (tx) => getTaskForExpense(tx, id))).toBeNull();
    expect(await as(adult, (tx) => getTaskForExpense(tx, randomUUID()))).toBeNull();
    expect(await as(adult, (tx) => getTaskForExpense(tx, "not-an-id"))).toBeNull();
    await as(adult, (tx) => deleteTask(tx, id));
    expect(await as(adult, (tx) => getTaskForExpense(tx, id))).toBeNull();
  });
});

describe("an expense from a task (AC-8.3, AC-8.4)", () => {
  it("007 AC-8.3 an expense saved from a task has source task and its id", async () => {
    const taskId = await doneTask();
    const expenseId = await as(partner, (tx) =>
      createExpense(
        tx,
        {
          amount: "45",
          categoryId: adult.categories.home_maintenance,
          description: "Fix the sink",
        },
        { source: "task", sourceId: taskId },
      ),
    );
    const expense = await as(adult, (tx) => getExpense(tx, expenseId));
    expect(expense).toMatchObject({
      amount: 4500,
      categoryId: adult.categories.home_maintenance,
      description: "Fix the sink",
      paidBy: partner.memberId,
      source: "task",
      sourceId: taskId,
    });
  });

  it("007 AC-8.4 the task shows its expense's current amount, and deleted in money", async () => {
    const taskId = await doneTask();
    const first = await as(adult, (tx) =>
      createExpense(
        tx,
        { amount: "45", categoryId: adult.categories.home_maintenance },
        { source: "task", sourceId: taskId },
      ),
    );
    // Done, not done after all and done again, Yes both times: both are listed (plan.md, point 3).
    const second = await as(adult, (tx) =>
      createExpense(
        tx,
        { amount: "20", categoryId: adult.categories.home_maintenance },
        { source: "task", sourceId: taskId },
      ),
    );
    await as(adult, (tx) => updateExpense(tx, first, { amount: "60" }));
    await as(adult, (tx) => deleteExpense(tx, second));

    const found = await as(partner, (tx) => listExpensesBySource(tx, "task", [taskId]));
    expect(found).toEqual([
      { id: first, sourceId: taskId, isMust: true, amount: 6000, deleted: false },
      { id: second, sourceId: taskId, isMust: true, amount: 2000, deleted: true },
    ]);
    // Another house sees none of them.
    expect(await as(other, (tx) => listExpensesBySource(tx, "task", [taskId]))).toEqual([]);
  });

  it("the source can't be set from the form's fields", async () => {
    const taskId = await doneTask();
    // Extra fields in the input (what a form could send) are dropped: a plain expense.
    const expenseId = await as(adult, (tx) =>
      createExpense(tx, {
        amount: "10",
        categoryId: adult.categories.home_maintenance,
        source: "task",
        sourceId: taskId,
      }),
    );
    expect(await as(adult, (tx) => getExpense(tx, expenseId))).toMatchObject({
      source: "manual",
      sourceId: null,
    });
    // Only "task" goes through createExpense: shopping and bills have their own paths.
    await expect(
      as(adult, (tx) =>
        createExpense(
          tx,
          { amount: "10", categoryId: adult.categories.home_maintenance },
          { source: "shopping", sourceId: taskId },
        ),
      ),
    ).rejects.toBeInstanceOf(ZodError);
  });
});
