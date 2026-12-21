import { sql } from "kysely";

import { actionsThatApply, runAction } from "@/app/(app)/(shell)/notifications/act-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withSystemTransaction, withUserTransaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import { zonedMoment } from "@/lib/zoned-time";
import {
  createDocument,
  deleteDocument,
  sendDueSnoozes,
  snoozeRenewal,
  type DocumentErrorCode,
} from "@/modules/documents";
import { addQuietPeriod, setTypeEnabled } from "@/modules/notifications";
import { addDays, alertUnassignedSoon, cancelTask, markDone, takeTask } from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 010, T017: "Remind me tomorrow" and "Remind me in a week" (research
// R6; AC-9.3 – AC-9.7). Each test has its own house of two adults, Dana and
// Yoni; Dana saves a document inside its window, so its renewal task is made
// and Yoni gets "Renewal coming up". The clock is fixed on today's date in
// Israel, the houses' time zone here.

const fixtures = new Fixtures();
const ZONE = "Asia/Jerusalem";

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);
const system = <T>(step: Parameters<typeof withSystemTransaction<T>>[0]) =>
  withSystemTransaction(step, fixtures.db);

const today = () => todayIn(ZONE);
/** A day from today (0 = today) at this time in Israel. */
const at = (days: number, time: `${number}:${number}`) =>
  zonedMoment(addDays(today(), days), time, ZONE);

type House = { dana: TestMember; yoni: TestMember; documentId: string; taskId: string };

/** A house of two adults with a document expiring in `expiresIn` days, saved by Dana. */
async function houseWithRenewal(name: string, expiresIn = 30): Promise<House> {
  const dana = await fixtures.houseWithMember(name);
  const yoni = await fixtures.memberWithLogin(dana.houseId, "adult", `${name} Yoni`);
  const documentId = await as(dana, (tx) =>
    createDocument(tx, {
      name: "Car insurance",
      type: "insurance",
      expiresOn: addDays(today(), expiresIn),
      leadDays: 60,
    }),
  );
  const { rows } = await sql<{ renewal_task_id: string }>`
    select renewal_task_id from documents.documents where id = ${documentId}`.execute(fixtures.db);
  return { dana, yoni, documentId, taskId: rows[0]!.renewal_task_id };
}

type Notice = {
  id: string;
  member_id: string;
  actions: string[];
  dedupe_key: string;
  read_at: Date | null;
  deliver_after: Date | null;
};

async function noticesOf(member: TestMember, taskId: string, type = "renewal_coming_up") {
  const { rows } = await sql<Notice>`
    select id, member_id, actions, dedupe_key, read_at, deliver_after from notifications.queue
    where member_id = ${member.memberId} and subject_id = ${taskId} and type = ${type}
    order by created_at, id`.execute(fixtures.db);
  return rows;
}

async function snoozesOf(taskId: string) {
  const { rows } = await sql<{
    member_id: string;
    remind_at: Date;
    sent_at: Date | null;
    deleted_at: Date | null;
  }>`
    select member_id, remind_at, sent_at, deleted_at from documents.renewal_snoozes
    where task_id = ${taskId} order by created_at`.execute(fixtures.db);
  return rows;
}

const snooze = (member: TestMember, taskId: string, days: 1 | 7, now: Date) =>
  as(member, (tx) => snoozeRenewal(tx, taskId, days, now));
const sendAt = (now: Date) => system((tx) => sendDueSnoozes(tx, now));

async function refusal(step: Promise<unknown>): Promise<DocumentErrorCode | string> {
  try {
    await step;
  } catch (error) {
    return (error as { code?: string }).code ?? String(error);
  }
  throw new Error("Expected a refusal");
}

beforeAll(() => requireSupabaseApi());
afterAll(() => fixtures.cleanUp());

describe("snoozes (research R6)", () => {
  it("010 AC-9.3 a snooze for tomorrow comes back to that adult only at 09:00 house time; in a week, 7 days later; it can be snoozed again", async () => {
    const { dana, yoni, taskId } = await houseWithRenewal("Snooze house");
    expect(await noticesOf(yoni, taskId)).toHaveLength(1);

    const { remindAt } = await snooze(yoni, taskId, 1, at(0, "10:00"));
    expect(remindAt).toEqual(at(1, "09:00"));

    await sendAt(at(1, "08:59"));
    expect(await noticesOf(yoni, taskId)).toHaveLength(1);
    await sendAt(at(1, "09:35"));
    const back = await noticesOf(yoni, taskId);
    expect(back).toHaveLength(2);
    expect(back[1]!.dedupe_key).toMatch(new RegExp(`^renewal:${taskId}:snooze:[0-9a-f-]{36}$`));
    expect(back[1]!.actions).toEqual(["take", "snooze_day", "snooze_week"]);
    // Dana didn't snooze: nothing for her, then or now.
    expect(await noticesOf(dana, taskId)).toEqual([]);

    // Again, for a week: 7 days from that day, at 09:00.
    const week = await snooze(yoni, taskId, 7, at(1, "09:40"));
    expect(week.remindAt).toEqual(at(8, "09:00"));
    await sendAt(at(7, "09:35"));
    expect(await noticesOf(yoni, taskId)).toHaveLength(2);
    await sendAt(at(8, "09:35"));
    expect(await noticesOf(yoni, taskId)).toHaveLength(3);
  });

  it("010 AC-9.4 a snooze isn't sent once the task is taken, done, cancelled or its document deleted", async () => {
    const taken = await houseWithRenewal("Snooze taken house");
    await snooze(taken.yoni, taken.taskId, 1, at(0, "10:00"));
    await as(taken.dana, (tx) => takeTask(tx, taken.taskId));

    const done = await houseWithRenewal("Snooze done house");
    await snooze(done.yoni, done.taskId, 1, at(0, "10:00"));
    await as(done.dana, (tx) => markDone(tx, done.taskId, { seenStatus: "open" }));

    const cancelled = await houseWithRenewal("Snooze cancelled house");
    await snooze(cancelled.yoni, cancelled.taskId, 1, at(0, "10:00"));
    await as(cancelled.dana, (tx) => cancelTask(tx, cancelled.taskId, { seenStatus: "open" }));

    const deleted = await houseWithRenewal("Snooze deleted house");
    await snooze(deleted.yoni, deleted.taskId, 1, at(0, "10:00"));
    await as(deleted.dana, (tx) => deleteDocument(tx, deleted.documentId));

    await sendAt(at(1, "09:35"));
    for (const house of [taken, done, cancelled, deleted]) {
      // Only the first, from when the task was made; the snooze is handled, unsent.
      expect(await noticesOf(house.yoni, house.taskId)).toHaveLength(1);
      expect((await snoozesOf(house.taskId))[0]!.sent_at).not.toBeNull();
    }
    // And a new snooze on a taken task is refused.
    expect(await refusal(snooze(taken.yoni, taken.taskId, 7, at(1, "10:00")))).toBe("changed");
  });

  it("010 AC-9.5 a snooze on or after the expiry date is refused", async () => {
    const soon = await houseWithRenewal("Snooze soon house", 5);
    expect(await refusal(snooze(soon.yoni, soon.taskId, 7, at(0, "10:00")))).toBe(
      "snooze-too-late",
    );
    await expect(snooze(soon.yoni, soon.taskId, 1, at(0, "10:00"))).resolves.toBeTruthy();

    const tomorrow = await houseWithRenewal("Snooze tomorrow house", 1);
    expect(await refusal(snooze(tomorrow.yoni, tomorrow.taskId, 1, at(0, "10:00")))).toBe(
      "snooze-too-late",
    );
    expect(await snoozesOf(tomorrow.taskId)).toEqual([]);
  });

  it("010 AC-9.6 a snooze that comes back in quiet hours waits for them to end; with Renewals off it's in the list but not on the phone; the 2-day alert still comes", async () => {
    const quiet = await houseWithRenewal("Snooze quiet house", 3);
    await as(quiet.yoni, (tx) =>
      addQuietPeriod(tx, { startDay: null, startTime: "08:00", endDay: null, endTime: "10:00" }),
    );
    await snooze(quiet.yoni, quiet.taskId, 1, at(0, "11:00"));
    await sendAt(at(1, "09:35"));
    const [, back] = await noticesOf(quiet.yoni, quiet.taskId);
    expect(back!.deliver_after).toEqual(at(1, "10:00"));

    const off = await houseWithRenewal("Snooze off house", 3);
    await as(off.yoni, (tx) => setTypeEnabled(tx, { type: "renewal_coming_up", enabled: false }));
    await snooze(off.yoni, off.taskId, 1, at(0, "11:00"));
    await sendAt(at(1, "09:35"));
    const [, listed] = await noticesOf(off.yoni, off.taskId);
    expect(listed).toBeDefined();
    expect(listed!.deliver_after).toBeNull();
    // Due within 2 days with nobody on it: "Nobody has taken" still comes.
    await system((tx) => alertUnassignedSoon(tx, at(1, "09:40")));
    expect(await noticesOf(off.yoni, off.taskId, "task_unassigned_soon")).toHaveLength(1);
  });

  it("010 AC-9.7 a snooze comes back as a new, unread notification", async () => {
    const { yoni, taskId } = await houseWithRenewal("Snooze unread house");
    const [first] = await noticesOf(yoni, taskId);
    await sql`update notifications.queue set read_at = now() where id = ${first!.id}`.execute(
      fixtures.db,
    );
    await snooze(yoni, taskId, 1, at(0, "10:00"));
    await sendAt(at(1, "09:35"));
    const [read, back] = await noticesOf(yoni, taskId);
    expect(read!.read_at).not.toBeNull();
    expect(back!.id).not.toBe(read!.id);
    expect(back!.read_at).toBeNull();
  });

  it("a new snooze replaces the earlier one; both adults snoozing each get their own; running the job twice sends each once", async () => {
    const { dana, yoni, taskId } = await houseWithRenewal("Snooze twice house");
    await snooze(yoni, taskId, 7, at(0, "10:00"));
    await snooze(yoni, taskId, 1, at(0, "10:05"));
    await snooze(dana, taskId, 1, at(0, "10:10"));
    const snoozes = await snoozesOf(taskId);
    expect(snoozes.filter((row) => row.deleted_at === null)).toHaveLength(2);
    expect(snoozes[0]!.deleted_at).not.toBeNull();

    await sendAt(at(1, "09:35"));
    await sendAt(at(1, "10:35"));
    expect(await noticesOf(yoni, taskId)).toHaveLength(2);
    // Dana saved it, so she had none at first; her snooze brings it to her once.
    expect(await noticesOf(dana, taskId)).toHaveLength(1);
    // Yoni's replaced week-long snooze never comes.
    await sendAt(at(7, "09:35"));
    expect(await noticesOf(yoni, taskId)).toHaveLength(2);
  });
});

describe("the snooze buttons (T018; research R6)", () => {
  /** A member's newest "Renewal coming up" about a task, as acting on it needs it. */
  async function newest(member: TestMember, taskId: string) {
    const { rows } = await sql<{ id: string; actions: string[] }>`
      select id, actions from notifications.queue
      where member_id = ${member.memberId} and subject_id = ${taskId} and type = 'renewal_coming_up'
      order by created_at desc limit 1`.execute(fixtures.db);
    return rows[0]!;
  }
  const offered = async (member: TestMember, taskId: string) => {
    const notice = await newest(member, taskId);
    return as(member, (tx) =>
      actionsThatApply(
        tx,
        { subject: { type: "task", id: taskId }, actions: notice.actions as never },
        member.memberId,
      ),
    );
  };
  const press = (member: TestMember, id: string, action: string) =>
    runAction(member.user, member.memberId, id, action, fixtures.db);

  it("010 AC-9.5 the snooze buttons are offered only while the task is open and before their time reaches the expiry", async () => {
    const month = await houseWithRenewal("Buttons month house", 30);
    expect(await offered(month.yoni, month.taskId)).toEqual(["take", "snooze_day", "snooze_week"]);

    const soon = await houseWithRenewal("Buttons soon house", 5);
    expect(await offered(soon.yoni, soon.taskId)).toEqual(["take", "snooze_day"]);

    await as(month.dana, (tx) => takeTask(tx, month.taskId));
    expect(await offered(month.yoni, month.taskId)).toEqual([]);
  });

  it("010 AC-9.2 I'll take it on a renewal notification takes the task, or says who has it", async () => {
    const { dana, yoni, taskId } = await houseWithRenewal("Buttons take house");
    // Dana gets her own after a snooze, so both have one to press.
    await snooze(dana, taskId, 1, at(0, "10:00"));
    await sendAt(at(1, "09:35"));

    const taken = await press(yoni, (await newest(yoni, taskId)).id, "take");
    expect(taken).toMatchObject({ status: "done", action: "take" });
    const late = await press(dana, (await newest(dana, taskId)).id, "take");
    expect(late).toEqual({
      status: "refused",
      refusal: "hasIt",
      values: { name: "Buttons take house Yoni" },
    });
    expect(await press(dana, (await newest(dana, taskId)).id, "snooze_week")).toEqual({
      status: "refused",
      refusal: "hasIt",
      values: { name: "Buttons take house Yoni" },
    });
  });

  it("010 AC-8.6 while documents are off, a renewal's buttons aren't offered and do nothing", async () => {
    const { yoni, taskId } = await houseWithRenewal("Buttons off house");
    const notice = await newest(yoni, taskId);
    const listed = await as(yoni, (tx) =>
      actionsThatApply(
        tx,
        {
          type: "renewal_coming_up",
          subject: { type: "task", id: taskId },
          actions: notice.actions as never,
        },
        yoni.memberId,
        new Map(),
        false,
      ),
    );
    expect(listed).toEqual([]);
    expect(
      await runAction(yoni.user, yoni.memberId, notice.id, "snooze_day", fixtures.db, false),
    ).toEqual({ status: "not-found" });
    expect(await snoozesOf(taskId)).toEqual([]);
  });

  it("010 AC-9.3 Remind me tomorrow from a notification saves the snooze and says when", async () => {
    const { yoni, taskId } = await houseWithRenewal("Buttons snooze house");
    const result = await press(yoni, (await newest(yoni, taskId)).id, "snooze_day");
    expect(result).toMatchObject({ status: "done", action: "snooze_day" });
    const remindAt = (result as { values: { remindAt: Date } }).values.remindAt;
    expect(remindAt).toEqual(at(1, "09:00"));
    expect((await snoozesOf(taskId)).filter((row) => row.deleted_at === null)).toHaveLength(1);
  });
});
