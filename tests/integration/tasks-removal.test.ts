import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { leaveHouse, removeMember } from "@/modules/identity";
import { releaseMemberTasks } from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 007, T002 (AC-10.3; research R10): a member who is removed or leaves
// gives back their waiting and accepted tasks to the open pool and leaves
// every rotation, in the same change. Their finished tasks and comments
// keep their name.

const fixtures = new Fixtures();
let admin: TestMember;

const as = <R>(user: SignedInUser, step: Parameters<typeof withUserTransaction<R>>[1]) =>
  withUserTransaction(user, step, fixtures.db);

/** Writes House A's tasks directly (the commands come in later tasks). */
async function addTask(values: Record<string, unknown>): Promise<string> {
  const id = randomUUID();
  await fixtures.db
    .insertInto("tasks.tasks")
    .values({ id, house_id: admin.houseId, type: "todo", title: "Task", ...values } as never)
    .execute();
  return id;
}

async function statusOf(id: string) {
  return fixtures.db
    .selectFrom("tasks.tasks")
    .select(["status", "assignee_id", "assigned_by", "done_by"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
}

/** One series rotating between the given members in order, with an optional fixed assignee. */
async function addSeries(rotation: string[], assigneeId: string | null = null): Promise<string> {
  const id = randomUUID();
  await fixtures.db
    .insertInto("tasks.series")
    .values({
      id,
      house_id: admin.houseId,
      frequency: "weekly",
      weekdays: [0, 3],
      starts_on: "2027-01-03",
      type: "todo",
      title: "Take out the trash",
      assignee_id: assigneeId,
    })
    .execute();
  for (const [position, member] of rotation.entries()) {
    await fixtures.db
      .insertInto("tasks.series_rotation")
      .values({ house_id: admin.houseId, series_id: id, member_id: member, position })
      .execute();
  }
  return id;
}

async function rotationOf(seriesId: string): Promise<string[]> {
  const rows = await fixtures.db
    .selectFrom("tasks.series_rotation")
    .select("member_id")
    .where("series_id", "=", seriesId)
    .where("deleted_at", "is", null)
    .orderBy("position")
    .execute();
  return rows.map((row) => row.member_id);
}

beforeAll(async () => {
  requireSupabaseApi();
  admin = await fixtures.houseWithMember("Tasks removal house");
  await sql`update identity.members set role = 'admin' where id = ${admin.memberId}`.execute(
    fixtures.db,
  );
});

afterAll(() => fixtures.cleanUp());

describe("removing and leaving (AC-10.3)", () => {
  it("007 AC-10.3 a removed member's waiting and accepted tasks go back to the open pool and they leave every rotation", async () => {
    const removed = await fixtures.memberWithLogin(admin.houseId, "adult", "To be removed");
    const other = await fixtures.memberWithLogin(admin.houseId, "adult", "Stays");
    const assigned = { assignee_id: removed.memberId, assigned_by: admin.memberId };
    const waiting = await addTask({ ...assigned, status: "waiting" });
    const accepted = await addTask({ ...assigned, status: "accepted" });
    const done = await addTask({
      ...assigned,
      status: "done",
      done_at: new Date(),
      done_by: removed.memberId,
      status_before_done: "accepted",
    });
    const othersTask = await addTask({
      assignee_id: other.memberId,
      assigned_by: admin.memberId,
      status: "accepted",
    });
    const deleted = await addTask({ ...assigned, status: "accepted", deleted_at: new Date() });
    const rotating = await addSeries([admin.memberId, removed.memberId, other.memberId]);
    const fixed = await addSeries([], removed.memberId);

    await as(admin.user, async (tx) => {
      await releaseMemberTasks(tx, removed.memberId);
      await removeMember(tx, removed.memberId);
    });

    // A deleted task too: restored later, it's open rather than waiting for someone who left.
    for (const id of [waiting, accepted, deleted]) {
      expect(await statusOf(id)).toEqual({
        status: "open",
        assignee_id: null,
        assigned_by: null,
        done_by: null,
      });
    }
    // History keeps their name; other people's tasks don't change.
    expect(await statusOf(done)).toMatchObject({
      status: "done",
      assignee_id: removed.memberId,
      done_by: removed.memberId,
    });
    expect(await statusOf(othersTask)).toMatchObject({
      status: "accepted",
      assignee_id: other.memberId,
    });
    // Out of the rotation, the others in the same order; a fixed series is open.
    expect(await rotationOf(rotating)).toEqual([admin.memberId, other.memberId]);
    const series = await fixtures.db
      .selectFrom("tasks.series")
      .select("assignee_id")
      .where("id", "=", fixed)
      .executeTakeFirstOrThrow();
    expect(series.assignee_id).toBeNull();

    // The audit log shows it as the admin's change.
    const { rows } = await sql<{ actor: string | null }>`
      select actor_member_id as actor from platform.audit_log
      where table_name = 'tasks.tasks' and row_id = ${waiting} and action = 'update'
      order by id desc limit 1`.execute(fixtures.db);
    expect(rows[0]?.actor).toBe(admin.memberId);
  });

  it("007 AC-10.3 a member who leaves gives back their tasks the same way", async () => {
    const leaver = await fixtures.memberWithLogin(admin.houseId, "adult", "Leaver");
    const accepted = await addTask({
      assignee_id: leaver.memberId,
      assigned_by: leaver.memberId,
      status: "accepted",
    });
    const rotating = await addSeries([leaver.memberId, admin.memberId]);

    await as(leaver.user, async (tx) => {
      await releaseMemberTasks(tx, leaver.memberId);
      await leaveHouse(tx);
    });

    expect(await statusOf(accepted)).toMatchObject({ status: "open", assignee_id: null });
    expect(await rotationOf(rotating)).toEqual([admin.memberId]);
  });

  it("releasing works only inside the caller's house", async () => {
    const elsewhere = await fixtures.houseWithMember("Other tasks house");
    const theirs = await fixtures.db
      .insertInto("tasks.tasks")
      .values({
        house_id: elsewhere.houseId,
        type: "todo",
        title: "Theirs",
        status: "accepted",
        assignee_id: elsewhere.memberId,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await as(admin.user, (tx) => releaseMemberTasks(tx, elsewhere.memberId));
    const row = await fixtures.db
      .selectFrom("tasks.tasks")
      .select(["status", "assignee_id"])
      .where("id", "=", theirs.id)
      .executeTakeFirstOrThrow();
    expect(row).toEqual({ status: "accepted", assignee_id: elsewhere.memberId });
  });
});
