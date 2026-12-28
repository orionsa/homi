import { randomBytes, randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withSystemTransaction, withUserTransaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import { localDayAndTime } from "@/lib/zoned-time";
import { FakePushService } from "@/lib/push/fake";
import { registerDevice, sendDue } from "@/modules/notifications";
import {
  addComment,
  alertUnassignedSoon,
  answerTask,
  cancelTask,
  createTask,
  createUpcomingOccurrences,
  deleteTask,
  getTaskState,
  restoreTask,
  takeTask,
  updateTask,
} from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 008, T009: what tasks tell notifications (AC-3.1, AC-3.2, AC-3.4,
// AC-3.7, AC-5.6; research R5, R9, R11).

const fixtures = new Fixtures();
let anna: TestMember;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

/** A new adult in Anna's house, so each test has its own people. */
const person = (name: string) => fixtures.memberWithLogin(anna.houseId, "adult", name);

const today = () => todayIn("Asia/Jerusalem");

type Row = {
  id: string;
  type: string;
  actor_member_id: string | null;
  subject_id: string | null;
  params: Record<string, unknown>;
  link: string;
  actions: string[];
  dedupe_key: string | null;
  withdrawn_at: Date | null;
};

/** A person's notifications, oldest first. */
async function rowsOf(member: TestMember, type?: string): Promise<Row[]> {
  const { rows } = await sql<Row>`
    select id, type, actor_member_id, subject_id, params, link, actions, dedupe_key, withdrawn_at
    from notifications.queue
    where member_id = ${member.memberId} and (${type ?? null}::text is null or type = ${type ?? null})
    order by created_at, id`.execute(fixtures.db);
  return rows;
}

beforeAll(async () => {
  requireSupabaseApi();
  anna = await fixtures.houseWithMember("Task notices house");
});

afterAll(() => fixtures.cleanUp());

describe("task notifications", () => {
  it("008 AC-3.1 assigning someone notifies them with accept and decline", async () => {
    const ben = await person("Ben");
    const dana = await person("Dana");
    const id = await as(anna, (tx) =>
      createTask(tx, { title: "Take Noam to the dentist", assigneeId: ben.memberId }),
    );
    expect(await rowsOf(ben)).toEqual([
      expect.objectContaining({
        type: "task_asked",
        actor_member_id: anna.memberId,
        subject_id: id,
        params: { title: "Take Noam to the dentist" },
        link: `/tasks/${id}`,
        actions: ["accept", "decline"],
        withdrawn_at: null,
      }),
    ]);

    // Given to Dana instead: Ben's ask no longer applies, Dana is asked.
    await as(anna, (tx) =>
      updateTask(tx, id, { assigneeId: dana.memberId, seenStatus: "waiting" }),
    );
    expect((await rowsOf(ben, "task_asked"))[0]!.withdrawn_at).not.toBeNull();
    expect(await rowsOf(dana, "task_asked")).toEqual([
      expect.objectContaining({ subject_id: id, actor_member_id: anna.memberId }),
    ]);
    // Cancelled: Dana's ask is withdrawn too (it stays in her list).
    await as(anna, (tx) => cancelTask(tx, id, { seenStatus: "waiting" }));
    expect((await rowsOf(dana, "task_asked"))[0]!.withdrawn_at).not.toBeNull();
  });

  it("008 AC-3.1 a repeating task asks each person once", async () => {
    const ben = await person("Ben");
    const dana = await person("Dana");
    await as(anna, (tx) =>
      createTask(tx, {
        title: "Take out the bins",
        dueOn: today(),
        rotation: [ben.memberId, dana.memberId],
        repeat: { frequency: "daily", interval: 1, startsOn: today() },
      }),
    );
    const benAsked = await rowsOf(ben, "task_asked");
    const danaAsked = await rowsOf(dana, "task_asked");
    expect(benAsked).toHaveLength(1);
    expect(danaAsked).toHaveLength(1);
    expect(benAsked[0]!.dedupe_key).toMatch(/^series:.+:asked$/);
    // About their own first turn.
    const benTask = await as(ben, (tx) => getTaskState(tx, benAsked[0]!.subject_id));
    expect(benTask).toMatchObject({ assigneeId: ben.memberId, status: "waiting" });

    // The daily job makes more turns: nobody is asked again.
    await withSystemTransaction(
      (tx) => createUpcomingOccurrences(tx, new Date(Date.now() + 10 * 86_400_000)),
      fixtures.db,
    );
    expect(await rowsOf(ben, "task_asked")).toHaveLength(1);
    expect(await rowsOf(dana, "task_asked")).toHaveLength(1);

    // Accepting any turn takes back the ask.
    const another = await sql<{ id: string }>`
      select id from tasks.tasks where series_id = (
        select series_id from tasks.tasks where id = ${benAsked[0]!.subject_id})
      and assignee_id = ${ben.memberId} and status = 'waiting'
      order by occurs_on desc limit 1`.execute(fixtures.db);
    await as(ben, (tx) =>
      answerTask(tx, another.rows[0]!.id, { answer: "accept", seenStatus: "waiting" }),
    );
    expect((await rowsOf(ben, "task_asked"))[0]!.withdrawn_at).not.toBeNull();
  });

  /** Anna's daily task, Ben's and Dana's in turn: both are asked. */
  const annasSeries = async (ben: TestMember, dana: TestMember) => {
    const first = await as(anna, (tx) =>
      createTask(tx, {
        title: "Water the plants",
        dueOn: today(),
        rotation: [ben.memberId, dana.memberId],
        repeat: { frequency: "daily", interval: 1, startsOn: today() },
      }),
    );
    const { rows } = await sql<{ id: string }>`
      select id from tasks.tasks
      where series_id = (select series_id from tasks.tasks where id = ${first})
      order by occurs_on`.execute(fixtures.db);
    return rows.map((row) => row.id);
  };

  it("008 AC-3.1, AC-3.7 someone else can undo deleting a repeating task that waits for an answer", async () => {
    const ben = await person("Ben");
    const dana = await person("Dana");
    const third = (await annasSeries(ben, dana))[2]!;

    await as(ben, (tx) => deleteTask(tx, third, "later"));
    await as(ben, (tx) => restoreTask(tx, third));

    expect(await as(ben, (tx) => getTaskState(tx, third))).toMatchObject({ status: "waiting" });
    // Ben brought it back: Dana is asked by him, and he isn't told about his own change.
    expect((await rowsOf(dana, "task_asked")).map((row) => row.actor_member_id)).toEqual([
      anna.memberId,
      ben.memberId,
    ]);
    expect(await rowsOf(ben, "task_asked")).toHaveLength(1);
  });

  it("008 AC-3.1, AC-3.7 someone else can change the turns of a repeating task that waits for an answer", async () => {
    const ben = await person("Ben");
    const dana = await person("Dana");
    const [first, second] = await annasSeries(ben, dana);
    // Dana's first turn, changed on its own: "from now on" leaves it as Anna asked.
    await as(anna, (tx) => updateTask(tx, second!, { title: "Water the roses" }, "one"));

    await as(ben, (tx) =>
      updateTask(
        tx,
        first!,
        { rotation: [ben.memberId, dana.memberId], seenStatus: "waiting" },
        "later",
      ),
    );

    expect((await rowsOf(dana, "task_asked")).map((row) => row.actor_member_id)).toEqual([
      anna.memberId,
      ben.memberId,
    ]);
    expect(await rowsOf(ben, "task_asked")).toHaveLength(1);
  });

  it("008 AC-3.2 whoever assigned it hears the answer and the reason", async () => {
    const ben = await person("Ben");
    const accepted = await as(anna, (tx) =>
      createTask(tx, { title: "Fix the gate", assigneeId: ben.memberId }),
    );
    await as(ben, (tx) => answerTask(tx, accepted, { answer: "accept", seenStatus: "waiting" }));
    const declined = await as(anna, (tx) =>
      createTask(tx, { title: "Paint the fence", assigneeId: ben.memberId }),
    );
    await as(ben, (tx) =>
      answerTask(tx, declined, {
        answer: "decline",
        reason: "Away this week",
        seenStatus: "waiting",
      }),
    );
    expect(await rowsOf(anna, "task_answered")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          subject_id: accepted,
          actor_member_id: ben.memberId,
          params: { title: "Fix the gate", answer: "accepted", reason: null },
          link: `/tasks/${accepted}`,
          actions: [],
        }),
        expect.objectContaining({
          subject_id: declined,
          params: { title: "Paint the fence", answer: "declined", reason: "Away this week" },
        }),
      ]),
    );
    // Both asks were answered: withdrawn.
    expect((await rowsOf(ben, "task_asked")).every((row) => row.withdrawn_at !== null)).toBe(true);
  });

  it("008 AC-3.4 a comment notifies the assignee and the creator once each", async () => {
    const ben = await person("Ben");
    const dana = await person("Dana");
    // Ben made it, Dana has it; Anna comments.
    const id = await as(ben, (tx) =>
      createTask(tx, { title: "Book the plumber", assigneeId: dana.memberId }),
    );
    const long = `Called them twice. ${"No answer yet. ".repeat(10)}`;
    await as(anna, (tx) => addComment(tx, id, { body: long }));
    for (const member of [ben, dana]) {
      const comments = await rowsOf(member, "task_comment");
      expect(comments).toEqual([
        expect.objectContaining({
          subject_id: id,
          actor_member_id: anna.memberId,
          link: `/tasks/${id}`,
        }),
      ]);
      const comment = comments[0]!.params.comment as string;
      expect(comment.length).toBeLessThanOrEqual(100);
      expect(comment.startsWith("Called them twice.")).toBe(true);
    }
    expect(await rowsOf(anna, "task_comment")).toEqual([]);

    // The creator who also has it is told once.
    const own = await as(ben, (tx) => createTask(tx, { title: "Mow the lawn" }));
    await as(ben, (tx) => takeTask(tx, own));
    await as(anna, (tx) => addComment(tx, own, { body: "The mower is in the shed" }));
    expect(
      (await rowsOf(ben, "task_comment")).filter((row) => row.subject_id === own),
    ).toHaveLength(1);
  });

  it("008 AC-3.7 assigning yourself and your own comment notify nobody", async () => {
    const ben = await person("Ben");
    const id = await as(ben, (tx) =>
      createTask(tx, { title: "Water the plants", assigneeId: ben.memberId }),
    );
    await as(ben, (tx) => addComment(tx, id, { body: "Done the balcony" }));
    expect(await rowsOf(ben)).toEqual([]);
  });

  it("008 AC-5.6 a task taken during quiet hours is not pushed when they end", async () => {
    const ben = await person("Ben");
    // Ben's phone, and quiet hours that last all day.
    await as(ben, (tx) =>
      registerDevice(tx, {
        endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
        keys: {
          p256dh: `B${randomBytes(64).toString("base64url")}`,
          auth: randomBytes(16).toString("base64url"),
        },
        userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/131.0 Mobile Safari/537.36",
      }),
    );
    await as(ben, (tx) =>
      sql`insert into notifications.quiet_hours (house_id, member_id, start_time, end_time)
        values (${ben.houseId}, ${ben.memberId}, '00:00', '23:59')`.execute(tx),
    );
    const id = await as(anna, (tx) =>
      createTask(tx, { title: "Call the electrician", assigneeId: ben.memberId }),
    );
    const [asked] = await rowsOf(ben, "task_asked");
    // Anna takes it back before Ben's quiet hours end.
    await as(anna, (tx) =>
      updateTask(tx, id, { assigneeId: anna.memberId, seenStatus: "waiting" }),
    );
    // The quiet hours end: the sender finds nothing to push about it.
    await sql`update notifications.queue set deliver_after = now() - interval '1 minute'
      where id = ${asked!.id}`.execute(fixtures.db);
    const fake = new FakePushService();
    await sendDue(fixtures.db, { memberId: ben.memberId, push: fake.push });
    expect(fake.pushes.map((each) => each.payload.id)).not.toContain(asked!.id);
    // Still in Ben's list.
    expect((await rowsOf(ben, "task_asked")).map((row) => row.id)).toEqual([asked!.id]);
  });
});

describe("nobody has taken (T011)", () => {
  /** A day `days` after today, on the house's clocks. */
  const dayAfter = (days: number) =>
    todayIn("Asia/Jerusalem", new Date(Date.now() + days * 86_400_000));

  it("008 AC-3.3 an open task due within 2 days notifies every adult once with I'll take it", async () => {
    const eli = await fixtures.houseWithMember("Open pool house");
    const gal = await fixtures.memberWithLogin(eli.houseId, "adult", "Gal");
    await fixtures.kidIn(eli.houseId, "Kid");
    const todo = await as(eli, (tx) => createTask(tx, { title: "Buy a gift", dueOn: dayAfter(1) }));
    const soon = localDayAndTime(new Date(Date.now() + 3 * 3_600_000), "Asia/Jerusalem");
    const appointment = await as(eli, (tx) =>
      createTask(tx, {
        type: "appointment",
        title: "Vet visit",
        date: soon.day,
        startTime: soon.time,
      }),
    );
    const later = await as(eli, (tx) =>
      createTask(tx, { title: "Renew passport", dueOn: dayAfter(5) }),
    );
    const taken = await as(eli, (tx) =>
      createTask(tx, { title: "Fix the tap", dueOn: dayAfter(1) }),
    );
    await as(gal, (tx) => takeTask(tx, taken));

    await withSystemTransaction((tx) => alertUnassignedSoon(tx), fixtures.db);

    for (const member of [eli, gal]) {
      const rows = await rowsOf(member, "task_unassigned_soon");
      expect(rows.map((row) => row.subject_id).sort()).toEqual([todo, appointment].sort());
      const forTodo = rows.find((row) => row.subject_id === todo)!;
      expect(forTodo).toMatchObject({
        actor_member_id: null,
        params: { title: "Buy a gift", on: dayAfter(1) },
        link: `/tasks/${todo}`,
        actions: ["take"],
        dedupe_key: `task:${todo}:unassigned-soon`,
      });
      expect(rows.find((row) => row.subject_id === appointment)!.params).toMatchObject({
        title: "Vet visit",
        at: expect.any(String),
      });
    }
    // Not the one due later, not the one taken before.
    expect((await rowsOf(eli)).some((row) => row.subject_id === later)).toBe(false);
    expect((await rowsOf(eli)).some((row) => row.subject_id === taken)).toBe(false);

    // The job twice adds nothing.
    await withSystemTransaction((tx) => alertUnassignedSoon(tx), fixtures.db);
    expect(await rowsOf(eli, "task_unassigned_soon")).toHaveLength(2);

    // Taking it now withdraws the unsent alert for everyone.
    await as(gal, (tx) => takeTask(tx, todo));
    const forTodo = (await rowsOf(eli, "task_unassigned_soon")).find(
      (row) => row.subject_id === todo,
    )!;
    expect(forTodo.withdrawn_at).not.toBeNull();
  });
});
