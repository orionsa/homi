import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { withSystemTransaction, withUserTransaction } from "@/lib/db/transaction";
import { enqueue, withdraw, type EnqueueInput } from "@/modules/notifications";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 008, T003: adding notifications to the list and queue, and taking
// them back (contracts/notifications-module.md; research R5, R8, R11).

const fixtures = new Fixtures();
let anna: TestMember;
let ben: TestMember;
let dana: TestMember;
let removed: TestMember;
let kidId: string;
let other: TestMember;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

type Row = {
  member_id: string;
  type: string;
  deliver_after: Date | null;
  withdrawn_at: Date | null;
  subject_id: string | null;
};

/** The notifications about one subject, as the database holds them. */
async function rowsAbout(subjectId: string): Promise<Row[]> {
  const { rows } = await sql<Row>`
    select member_id, type, deliver_after, withdrawn_at, subject_id
    from notifications.queue
    where subject_id = ${subjectId} and deleted_at is null
    order by member_id`.execute(fixtures.db);
  return rows;
}

/** "Anna asked you to take", about a new task id each time. */
function asked(recipients: string[], extra: Partial<EnqueueInput> = {}): EnqueueInput {
  return {
    houseId: anna.houseId,
    recipients,
    actorMemberId: anna.memberId,
    type: "task_asked",
    subject: { type: "task", id: randomUUID() },
    params: { title: "Take out the bins" },
    link: "/tasks",
    actions: ["accept", "decline"],
    ...extra,
  };
}

beforeAll(async () => {
  requireSupabaseApi();
  anna = await fixtures.houseWithMember("Notify house");
  ben = await fixtures.memberWithLogin(anna.houseId, "adult", "Ben");
  dana = await fixtures.memberWithLogin(anna.houseId, "adult", "Dana");
  removed = await fixtures.removedMemberWithLogin(anna.houseId, "Gone");
  kidId = await fixtures.kidIn(anna.houseId, "Kid");
  other = await fixtures.houseWithMember("Other notify house");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

afterAll(() => fixtures.cleanUp());

describe("enqueue", () => {
  it("008 AC-2.1 every notification is kept for its recipient, whether or not it will be pushed", async () => {
    const input = asked([ben.memberId]);
    expect(await as(anna, (tx) => enqueue(tx, input))).toBe(1);
    const rows = await rowsAbout(input.subject!.id);
    expect(rows).toEqual([
      expect.objectContaining({ member_id: ben.memberId, type: "task_asked", withdrawn_at: null }),
    ]);
    expect(rows[0]!.deliver_after).not.toBeNull();
    // Ben sees it in their own list.
    const { rows: mine } = await as(ben, (tx) =>
      sql<{ id: string }>`select id from notifications.queue
        where subject_id = ${input.subject!.id}`.execute(tx),
    );
    expect(mine).toHaveLength(1);
  });

  it("008 AC-3.7 the person who caused it gets nothing", async () => {
    const input = asked([anna.memberId, ben.memberId]);
    expect(await as(anna, (tx) => enqueue(tx, input))).toBe(1);
    expect((await rowsAbout(input.subject!.id)).map((row) => row.member_id)).toEqual([
      ben.memberId,
    ]);
  });

  it("008 AC-3.11 kids, removed members and other houses' members are never notified", async () => {
    const input = asked([kidId, removed.memberId, other.memberId, dana.memberId]);
    expect(await as(anna, (tx) => enqueue(tx, input))).toBe(1);
    expect((await rowsAbout(input.subject!.id)).map((row) => row.member_id)).toEqual([
      dana.memberId,
    ]);
    // A job notifying one house can't reach another's members either.
    const job = asked([other.memberId], { actorMemberId: null });
    expect(await withSystemTransaction((tx) => enqueue(tx, job), fixtures.db)).toBe(0);
    expect(await rowsAbout(job.subject!.id)).toEqual([]);
    // A person can't notify another house at all.
    await expect(
      as(other, (tx) => enqueue(tx, asked([ben.memberId], { actorMemberId: other.memberId }))),
    ).resolves.toBe(0);
  });

  it("008 AC-5.2 a type turned off is in the list with no phone notification", async () => {
    await as(dana, (tx) =>
      sql`insert into notifications.preferences (house_id, member_id, type, enabled)
        values (${dana.houseId}, ${dana.memberId}, 'task_comment', false)`.execute(tx),
    );
    const subject = { type: "task" as const, id: randomUUID() };
    const comment = {
      houseId: anna.houseId,
      recipients: [dana.memberId, ben.memberId],
      actorMemberId: anna.memberId,
      type: "task_comment" as const,
      subject,
      params: { title: "Dentist", comment: "Moved to Thursday" },
      link: "/tasks",
    };
    expect(await as(anna, (tx) => enqueue(tx, comment))).toBe(2);
    const rows = await rowsAbout(subject.id);
    expect(rows.find((row) => row.member_id === dana.memberId)?.deliver_after).toBeNull();
    expect(rows.find((row) => row.member_id === ben.memberId)?.deliver_after).not.toBeNull();
  });

  it("008 AC-5.4 inside a quiet period the notification waits until it ends", async () => {
    // Every night 22:00–07:00; Jerusalem is UTC+2 in January.
    await as(ben, (tx) =>
      sql`insert into notifications.quiet_hours (house_id, member_id, start_time, end_time)
        values (${ben.houseId}, ${ben.memberId}, '22:00', '07:00')`.execute(tx),
    );
    const night = new Date("2027-01-12T21:00:00Z"); // 23:00 at home
    const input = asked([ben.memberId]);
    await as(anna, (tx) => enqueue(tx, input, night));
    const [row] = await rowsAbout(input.subject!.id);
    // In the list at once; pushed when the quiet period ends at 07:00.
    expect(row!.deliver_after?.toISOString()).toBe("2027-01-13T05:00:00.000Z");

    // Outside it, at once, by the database's clock (which the sender uses too).
    const day = new Date("2027-01-12T10:00:00Z");
    const later = asked([ben.memberId]);
    await as(anna, (tx) => enqueue(tx, later, day));
    const at = (await rowsAbout(later.subject!.id))[0]!.deliver_after!;
    expect(Math.abs(at.getTime() - Date.now())).toBeLessThan(60_000);

    // Quiet all week: only in the list, never pushed.
    await as(dana, (tx) =>
      sql`insert into notifications.quiet_hours
          (house_id, member_id, start_day, start_time, end_day, end_time)
        values (${dana.houseId}, ${dana.memberId}, 0, '00:00', 3, '12:00'),
               (${dana.houseId}, ${dana.memberId}, 3, '12:00', 0, '00:00')`.execute(tx),
    );
    const always = asked([dana.memberId]);
    expect(await as(anna, (tx) => enqueue(tx, always, day))).toBe(1);
    expect((await rowsAbout(always.subject!.id))[0]!.deliver_after).toBeNull();
  });

  it("a second enqueue with the same once-only key adds nothing", async () => {
    const dedupeKey = `task:${randomUUID()}:unassigned-soon`;
    const subject = { type: "task" as const, id: randomUUID() };
    const job: EnqueueInput = {
      houseId: anna.houseId,
      recipients: [anna.memberId, ben.memberId],
      type: "task_unassigned_soon",
      subject,
      params: { title: "Water the plants", on: "2027-03-05" },
      link: "/tasks",
      actions: ["take"],
      dedupeKey,
    };
    expect(await withSystemTransaction((tx) => enqueue(tx, job), fixtures.db)).toBe(2);
    expect(await withSystemTransaction((tx) => enqueue(tx, job), fixtures.db)).toBe(0);
    expect(await rowsAbout(subject.id)).toHaveLength(2);
  });

  it("refuses values or buttons that don't fit the type, and notifying as someone else", async () => {
    await expect(
      as(anna, (tx) => enqueue(tx, asked([ben.memberId], { params: {} }))),
    ).rejects.toThrow();
    await expect(
      as(anna, (tx) => enqueue(tx, asked([ben.memberId], { actions: ["paid"] }))),
    ).rejects.toThrow();
    await expect(
      as(anna, (tx) => enqueue(tx, asked([dana.memberId], { actorMemberId: ben.memberId }))),
    ).rejects.toEqual(expect.objectContaining({ name: "NotificationError", code: "not-allowed" }));
  });

  it("008 AC-7.4 in production with the switch off nothing is enqueued", async () => {
    const { rows } = await sql<{ enabled: boolean }>`
      select enabled_in_production as enabled from platform.release_switches
      where feature = 'notifications'`.execute(fixtures.db);
    expect(rows[0]?.enabled).toBe(false);

    vi.stubEnv("HOMI_ENV", "production");
    const input = asked([ben.memberId]);
    expect(await as(anna, (tx) => enqueue(tx, input))).toBe(0);
    expect(await rowsAbout(input.subject!.id)).toEqual([]);

    // On previews and locally the switch is on.
    vi.stubEnv("HOMI_ENV", "test");
    expect(await as(anna, (tx) => enqueue(tx, input))).toBe(1);
  });
});

describe("withdraw", () => {
  it("008 AC-5.6 withdrawn notifications are not pushed and stay in the list", async () => {
    const subject = { type: "task" as const, id: randomUUID() };
    await as(anna, (tx) => enqueue(tx, asked([ben.memberId, dana.memberId], { subject })));
    await as(anna, (tx) =>
      enqueue(tx, {
        houseId: anna.houseId,
        recipients: [ben.memberId],
        actorMemberId: anna.memberId,
        type: "task_comment",
        subject,
        params: { title: "Take out the bins", comment: "Thanks" },
        link: "/tasks",
      }),
    );
    // One was already sent: it isn't withdrawn.
    await sql`update notifications.queue set sent_at = now()
      where subject_id = ${subject.id} and member_id = ${dana.memberId}`.execute(fixtures.db);

    expect(await as(anna, (tx) => withdraw(tx, { subject, types: ["task_asked"] }))).toBe(1);
    const rows = await rowsAbout(subject.id);
    expect(rows).toHaveLength(3); // all still in the lists
    const of = (member: string, type: string) =>
      rows.find((row) => row.member_id === member && row.type === type)!;
    expect(of(ben.memberId, "task_asked").withdrawn_at).not.toBeNull();
    expect(of(ben.memberId, "task_comment").withdrawn_at).toBeNull(); // another type
    expect(of(dana.memberId, "task_asked").withdrawn_at).toBeNull(); // already sent

    // Another house can't withdraw them.
    const comment = { subject, types: ["task_comment" as const] };
    expect(await as(other, (tx) => withdraw(tx, comment))).toBe(0);
    // A job can.
    expect(await withSystemTransaction((tx) => withdraw(tx, comment), fixtures.db)).toBe(1);
  });
});
