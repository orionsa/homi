import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { runAction } from "@/app/(app)/(shell)/notifications/act-core";
import { withSystemTransaction, withUserTransaction } from "@/lib/db/transaction";
import { financeBillsWaitingJob } from "@/lib/jobs/financeBillsWaiting";
import { monthOf, todayIn } from "@/lib/months";
import { zonedMoment } from "@/lib/zoned-time";
import { createBill, getBillPeriodState } from "@/modules/finance";
import { enqueue } from "@/modules/notifications";
import { alertUnassignedSoon, createTask, getTaskState, updateTask } from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 008, T012: a button on a notification does what the app's button
// does (AC-3.8; research R7). The action route's own checks (same site,
// signed in) are in src/app/api/notifications/[id]/action/route.test.ts.

const fixtures = new Fixtures();
type MoneyMember = TestMember & { categories: Record<string, string> };
let anna: MoneyMember;

const ZONE = "Asia/Jerusalem";
const today = todayIn(ZONE);

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

const person = (name: string) => fixtures.memberWithLogin(anna.houseId, "adult", name);

/** Presses a button on one of `member`'s notifications. */
const press = (member: TestMember, id: string, action: string) =>
  runAction(member.user, member.memberId, id, action, fixtures.db);

/** The member's newest notification of a type about a subject. */
async function notificationOf(member: TestMember, type: string, subjectId: string) {
  const { rows } = await sql<{ id: string; read_at: Date | null }>`
    select id, read_at from notifications.queue
    where member_id = ${member.memberId} and type = ${type} and subject_id = ${subjectId}
    order by created_at desc limit 1`.execute(fixtures.db);
  return rows[0]!;
}

const taskOf = async (member: TestMember, id: string) =>
  (await as(member, (tx) => getTaskState(tx, id)))!;

beforeAll(async () => {
  requireSupabaseApi();
  anna = await fixtures.moneyHouse("Action house");
});

afterAll(() => fixtures.cleanUp());

describe("acting from a notification", () => {
  it("008 AC-3.8 accept, decline, I'll take it, done and paid from a notification do what the app's buttons do", async () => {
    const ben = await person("Ben");

    // Accept: the task is Ben's, and Anna hears it.
    const one = await as(anna, (tx) =>
      createTask(tx, { title: "Book the dentist", assigneeId: ben.memberId }),
    );
    const asked = await notificationOf(ben, "task_asked", one);
    expect(await press(ben, asked.id, "accept")).toEqual({
      status: "done",
      action: "accept",
      values: { title: "Book the dentist" },
    });
    expect(await taskOf(ben, one)).toMatchObject({ status: "accepted", assigneeId: ben.memberId });
    expect((await notificationOf(ben, "task_asked", one)).read_at).not.toBeNull();
    const answered = await notificationOf(anna, "task_answered", one);
    expect(answered).toBeDefined();

    // Decline, with no reason: back to the open pool.
    const two = await as(anna, (tx) =>
      createTask(tx, { title: "Paint the fence", assigneeId: ben.memberId }),
    );
    const askedTwo = await notificationOf(ben, "task_asked", two);
    expect((await press(ben, askedTwo.id, "decline")).status).toBe("done");
    expect(await taskOf(ben, two)).toMatchObject({ status: "open", assigneeId: null });
    const { rows: declined } = await sql<{ declined_by: string; decline_reason: string | null }>`
      select declined_by, decline_reason from tasks.tasks where id = ${two}`.execute(fixtures.db);
    expect(declined[0]).toEqual({ declined_by: ben.memberId, decline_reason: null });

    // I'll take it, from "nobody has taken".
    const tomorrow = todayIn(ZONE, new Date(Date.now() + 86_400_000));
    const three = await as(anna, (tx) => createTask(tx, { title: "Buy a gift", dueOn: tomorrow }));
    await withSystemTransaction((tx) => alertUnassignedSoon(tx), fixtures.db);
    const soon = await notificationOf(ben, "task_unassigned_soon", three);
    expect((await press(ben, soon.id, "take")).status).toBe("done");
    expect(await taskOf(ben, three)).toMatchObject({
      status: "accepted",
      assigneeId: ben.memberId,
    });

    // Done, from a reminder (the reminders job comes with T014).
    await withSystemTransaction(
      (tx) =>
        enqueue(tx, {
          houseId: anna.houseId,
          recipients: [ben.memberId],
          type: "task_reminder",
          subject: { type: "task", id: one },
          params: { title: "Book the dentist", on: today },
          link: `/tasks/${one}`,
          actions: ["done"],
        }),
      fixtures.db,
    );
    const reminder = await notificationOf(ben, "task_reminder", one);
    expect((await press(ben, reminder.id, "done")).status).toBe("done");
    expect((await taskOf(ben, one)).status).toBe("done");

    // Paid, from "bill waiting".
    const bill = await as(anna, (tx) =>
      createBill(tx, {
        name: "Rent",
        amount: "420",
        categoryId: anna.categories.housing,
        frequency: "monthly",
        firstDueOn: today,
        isFixed: true,
      }),
    );
    await withSystemTransaction(
      financeBillsWaitingJob(
        () => "local",
        () => zonedMoment(today, "09:30", ZONE),
      ),
      fixtures.db,
    );
    const period = `${bill}:${monthOf(today)}`;
    const waiting = await notificationOf(ben, "bill_waiting", period);
    expect(await press(ben, waiting.id, "paid")).toEqual({
      status: "done",
      action: "paid",
      values: { bill: "Rent" },
    });
    expect(await as(ben, (tx) => getBillPeriodState(tx, period))).toMatchObject({ paid: true });
  });

  it("008 AC-3.8 an action that no longer applies changes nothing and says why", async () => {
    const ben = await person("Ben");
    const dana = await person("Dana");
    const id = await as(anna, (tx) =>
      createTask(tx, { title: "Call the plumber", assigneeId: ben.memberId }),
    );
    const asked = await notificationOf(ben, "task_asked", id);
    // Anna gives it to Dana before Ben answers.
    await as(anna, (tx) =>
      updateTask(tx, id, { assigneeId: dana.memberId, seenStatus: "waiting" }),
    );
    expect(await press(ben, asked.id, "accept")).toEqual({
      status: "refused",
      refusal: "reassigned",
    });
    expect(await taskOf(ben, id)).toMatchObject({ status: "waiting", assigneeId: dana.memberId });
    // Still marked read: Ben saw it.
    expect((await notificationOf(ben, "task_asked", id)).read_at).not.toBeNull();

    // "I'll take it" after someone took it.
    const tomorrow = todayIn(ZONE, new Date(Date.now() + 86_400_000));
    const open = await as(anna, (tx) => createTask(tx, { title: "Feed the cat", dueOn: tomorrow }));
    await withSystemTransaction((tx) => alertUnassignedSoon(tx), fixtures.db);
    const soonBen = await notificationOf(ben, "task_unassigned_soon", open);
    const soonDana = await notificationOf(dana, "task_unassigned_soon", open);
    expect((await press(dana, soonDana.id, "take")).status).toBe("done");
    expect(await press(ben, soonBen.id, "take")).toEqual({ status: "refused", refusal: "taken" });
    expect(await taskOf(ben, open)).toMatchObject({ assigneeId: dana.memberId });
  });

  it("another person's notification, or a button it doesn't offer, is not found", async () => {
    const ben = await person("Ben");
    const dana = await person("Dana");
    const id = await as(anna, (tx) =>
      createTask(tx, { title: "Water the garden", assigneeId: ben.memberId }),
    );
    const asked = await notificationOf(ben, "task_asked", id);
    expect(await press(dana, asked.id, "accept")).toEqual({ status: "not-found" });
    expect(await press(ben, asked.id, "take")).toEqual({ status: "not-found" });
    expect(await press(ben, asked.id, "open_list")).toEqual({ status: "not-found" });
    expect(await taskOf(ben, id)).toMatchObject({ status: "waiting", assigneeId: ben.memberId });
    expect((await notificationOf(ben, "task_asked", id)).read_at).toBeNull();
  });
});
