import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import {
  answerTask,
  countWaitingForMe,
  createTask,
  getTask,
  listTasks,
  listWaitingForMe,
  takeTask,
  updateTask,
} from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 007, T007: assigning another adult, answering, and reassigning
// (contracts/tasks-module.md; data-model.md "Status changes").

const fixtures = new Fixtures();
let asker: TestMember;
let partner: TestMember;
let third: TestMember;
let kid: string;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

/** A task the asker assigns to the partner: Waiting for them. */
const askPartner = (title: string) =>
  as(asker, (tx) => createTask(tx, { title, assigneeId: partner.memberId }));

beforeAll(async () => {
  requireSupabaseApi();
  asker = await fixtures.houseWithMember("Asking house");
  partner = await fixtures.memberWithLogin(asker.houseId, "adult", "Partner");
  third = await fixtures.memberWithLogin(asker.houseId, "admin", "Grandma");
  kid = await fixtures.kidIn(asker.houseId, "Noam");
});

afterAll(() => fixtures.cleanUp());

describe("asking another adult (AC-2.1)", () => {
  it("007 AC-2.1 assigning another adult makes it waiting, with who asked", async () => {
    const id = await askPartner("Take Noam to the dentist");
    const task = await as(asker, (tx) => getTask(tx, id));
    expect(task.status).toBe("waiting");
    expect(task.assignee?.id).toBe(partner.memberId);
    expect(task.assignedBy?.id).toBe(asker.memberId);
    // Not in anyone's "My tasks" nor in the open pool until answered.
    expect(ids(await as(partner, (tx) => listTasks(tx, "mine")))).not.toContain(id);
    expect(ids(await as(asker, (tx) => listTasks(tx, "open")))).not.toContain(id);
    expect(ids(await as(partner, (tx) => listWaitingForMe(tx)))).toContain(id);
  });

  it("only an active adult can be asked: not a kid, nor someone outside the house", async () => {
    const outsider = await fixtures.houseWithMember("Elsewhere");
    for (const assigneeId of [kid, outsider.memberId]) {
      await expect(
        as(asker, (tx) => createTask(tx, { title: "Hm", assigneeId })),
      ).rejects.toMatchObject({ code: "not-adult" });
    }
    const removed = await fixtures.removedMemberWithLogin(asker.houseId, "Gone");
    await expect(
      as(asker, (tx) => createTask(tx, { title: "Hm", assigneeId: removed.memberId })),
    ).rejects.toMatchObject({ code: "not-adult" });
  });
});

describe("answering (AC-2.3, AC-2.4, AC-2.5, AC-2.7)", () => {
  it("007 AC-2.3 accepting makes it accepted and in my tasks", async () => {
    const id = await askPartner("Book the hall");
    await as(partner, (tx) => answerTask(tx, id, { answer: "accept", seenStatus: "waiting" }));
    const task = await as(partner, (tx) => getTask(tx, id));
    expect(task.status).toBe("accepted");
    expect(task.assignee?.id).toBe(partner.memberId);
    expect(ids(await as(partner, (tx) => listTasks(tx, "mine")))).toContain(id);
    expect(ids(await as(partner, (tx) => listWaitingForMe(tx)))).not.toContain(id);
  });

  it("007 AC-2.4 declining puts it back in the open pool, with the reason", async () => {
    const id = await askPartner("Pick up the cake");
    await as(partner, (tx) =>
      answerTask(tx, id, {
        answer: "decline",
        reason: "  I'm abroad that week ",
        seenStatus: "waiting",
      }),
    );
    const task = await as(asker, (tx) => getTask(tx, id));
    expect(task.status).toBe("open");
    expect(task.assignee).toBeNull();
    expect(task.declined).toMatchObject({ reason: "I'm abroad that week" });
    expect(task.declined?.by?.id).toBe(partner.memberId);
    expect(ids(await as(asker, (tx) => listTasks(tx, "open")))).toContain(id);
    // A decline with no reason is fine too; a reason over 200 characters isn't.
    const other = await askPartner("Fix the bike");
    await expect(
      as(partner, (tx) =>
        answerTask(tx, other, {
          answer: "decline",
          reason: "x".repeat(201),
          seenStatus: "waiting",
        }),
      ),
    ).rejects.toThrow();
    await as(partner, (tx) => answerTask(tx, other, { answer: "decline", seenStatus: "waiting" }));
    expect((await as(asker, (tx) => getTask(tx, other))).declined).toMatchObject({ reason: null });
  });

  it("007 AC-2.5 the decline shows on the task and its open-pool row until someone takes or assigns it", async () => {
    const id = await askPartner("Call the electrician");
    await as(partner, (tx) =>
      answerTask(tx, id, { answer: "decline", reason: "No time", seenStatus: "waiting" }),
    );
    const poolRow = (await as(asker, (tx) => listTasks(tx, "open"))).find((row) => row.id === id);
    expect(poolRow?.declined?.by?.id).toBe(partner.memberId);
    expect(poolRow?.declined?.reason).toBe("No time");

    // Taking it clears the decline.
    await as(third, (tx) => takeTask(tx, id));
    expect((await as(asker, (tx) => getTask(tx, id))).declined).toBeNull();

    // Assigning it clears it too.
    const again = await askPartner("Call the plumber");
    await as(partner, (tx) => answerTask(tx, again, { answer: "decline", seenStatus: "waiting" }));
    await as(asker, (tx) =>
      updateTask(tx, again, { assigneeId: third.memberId, seenStatus: "open" }),
    );
    expect((await as(asker, (tx) => getTask(tx, again))).declined).toBeNull();
  });

  it("007 AC-2.7 only the assignee may accept or decline", async () => {
    const id = await askPartner("Renew the passport");
    for (const someone of [asker, third]) {
      await expect(
        as(someone, (tx) => answerTask(tx, id, { answer: "accept", seenStatus: "waiting" })),
      ).rejects.toMatchObject({ code: "not-assignee" });
      // They see who it waits for, without Accept or Decline.
      const task = await as(someone, (tx) => getTask(tx, id));
      expect(task.assignee?.id).toBe(partner.memberId);
      expect(task.buttons).not.toContain("accept");
      expect(task.buttons).not.toContain("decline");
    }
    expect((await as(partner, (tx) => getTask(tx, id))).buttons).toEqual(
      expect.arrayContaining(["accept", "decline"]),
    );
  });
});

describe("reassigning (AC-2.6)", () => {
  it("007 AC-2.6 reassigning: another adult waits, myself is accepted, nobody is open", async () => {
    const id = await askPartner("Clean the gutters");
    await as(partner, (tx) => answerTask(tx, id, { answer: "accept", seenStatus: "waiting" }));

    // An accepted task given to another adult waits for them.
    await as(partner, (tx) =>
      updateTask(tx, id, { assigneeId: third.memberId, seenStatus: "accepted" }),
    );
    let task = await as(asker, (tx) => getTask(tx, id));
    expect(task).toMatchObject({ status: "waiting" });
    expect(task.assignee?.id).toBe(third.memberId);
    expect(task.assignedBy?.id).toBe(partner.memberId);

    // To myself: accepted.
    await as(asker, (tx) =>
      updateTask(tx, id, { assigneeId: asker.memberId, seenStatus: "waiting" }),
    );
    task = await as(asker, (tx) => getTask(tx, id));
    expect(task.status).toBe("accepted");
    expect(task.assignee?.id).toBe(asker.memberId);

    // To nobody: open.
    await as(asker, (tx) => updateTask(tx, id, { assigneeId: null, seenStatus: "accepted" }));
    task = await as(asker, (tx) => getTask(tx, id));
    expect(task.status).toBe("open");
    expect(task.assignee).toBeNull();

    // A reassignment from a status the person didn't see is refused.
    await expect(
      as(asker, (tx) =>
        updateTask(tx, id, { assigneeId: partner.memberId, seenStatus: "accepted" }),
      ),
    ).rejects.toMatchObject({ code: "changed", now: { status: "open", assigneeId: null } });
  });
});

describe("nothing you did yourself is news (AC-2.8)", () => {
  it("007 AC-2.8 assigning yourself never counts as waiting for your answer", async () => {
    const before = await as(asker, (tx) => countWaitingForMe(tx));
    const mine = await as(asker, (tx) =>
      createTask(tx, { title: "My own", assigneeId: asker.memberId }),
    );
    const open = await as(asker, (tx) => createTask(tx, { title: "Open one" }));
    await as(asker, (tx) =>
      updateTask(tx, open, { assigneeId: asker.memberId, seenStatus: "open" }),
    );
    expect(await as(asker, (tx) => countWaitingForMe(tx))).toBe(before);
    expect(ids(await as(asker, (tx) => listWaitingForMe(tx)))).not.toEqual(
      expect.arrayContaining([mine, open]),
    );

    // Someone else asking does count, for the person asked only.
    const partnerBefore = await as(partner, (tx) => countWaitingForMe(tx));
    await askPartner("Count me");
    expect(await as(partner, (tx) => countWaitingForMe(tx))).toBe(partnerBefore + 1);
    expect(await as(asker, (tx) => countWaitingForMe(tx))).toBe(before);
  });
});
