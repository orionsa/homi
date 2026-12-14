import { setTimeout as wait } from "node:timers/promises";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import { answerTask, createTask, getTask, TaskError, updateTask } from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 007, T007 (research R3): two people acting on the same task at once.
// The row lock makes the check and the change one step, so the second
// person sees what the first did and is told.

const fixtures = new Fixtures();
let asker: TestMember;
let partner: TestMember;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

/** Runs `first`, holding its transaction open a moment, and `second` just after it starts. */
async function atOnce(
  first: (tx: Parameters<Parameters<typeof withUserTransaction>[1]>[0]) => Promise<unknown>,
  firstBy: TestMember,
  second: (tx: Parameters<Parameters<typeof withUserTransaction>[1]>[0]) => Promise<unknown>,
  secondBy: TestMember,
) {
  return Promise.allSettled([
    as(firstBy, async (tx) => {
      await first(tx);
      await wait(300);
    }),
    (async () => {
      await wait(50);
      return as(secondBy, second);
    })(),
  ]);
}

beforeAll(async () => {
  requireSupabaseApi();
  asker = await fixtures.houseWithMember("Racing tasks house");
  partner = await fixtures.memberWithLogin(asker.houseId, "adult", "Partner");
});

afterAll(() => fixtures.cleanUp());

describe("at the same moment (research R3)", () => {
  it("accepting a task reassigned a moment earlier is refused with changed", async () => {
    const id = await as(asker, (tx) =>
      createTask(tx, { title: "Walk the dog", assigneeId: partner.memberId }),
    );
    // The asker takes it back for themself while the partner accepts.
    const [taken, accepted] = await atOnce(
      (tx) => updateTask(tx, id, { assigneeId: asker.memberId, seenStatus: "waiting" }),
      asker,
      (tx) => answerTask(tx, id, { answer: "accept", seenStatus: "waiting" }),
      partner,
    );
    expect(taken.status).toBe("fulfilled");
    expect(accepted.status).toBe("rejected");
    const refusal = (accepted as PromiseRejectedResult).reason as TaskError;
    expect(refusal).toBeInstanceOf(TaskError);
    expect(refusal.code).toBe("changed");
    expect(refusal.now).toEqual({ status: "accepted", assigneeId: asker.memberId });
    expect((await as(asker, (tx) => getTask(tx, id))).assignee?.id).toBe(asker.memberId);
  });

  it("two answers at once: one wins", async () => {
    const id = await as(asker, (tx) =>
      createTask(tx, { title: "Buy a gift", assigneeId: partner.memberId }),
    );
    // The same person on two phones: accept on one, decline on the other.
    const [first, second] = await atOnce(
      (tx) => answerTask(tx, id, { answer: "accept", seenStatus: "waiting" }),
      partner,
      (tx) => answerTask(tx, id, { answer: "decline", seenStatus: "waiting" }),
      partner,
    );
    expect(first.status).toBe("fulfilled");
    expect(second.status).toBe("rejected");
    expect(((second as PromiseRejectedResult).reason as TaskError).code).toBe("changed");
    const task = await as(asker, (tx) => getTask(tx, id));
    expect(task.status).toBe("accepted");
    expect(task.declined).toBeNull();
  });
});
