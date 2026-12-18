import { randomBytes, randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withSystemTransaction, withUserTransaction } from "@/lib/db/transaction";
import { leaveHouse, removeMember } from "@/modules/identity";
import {
  addQuietPeriod,
  enqueue,
  eraseMember,
  listMine,
  releaseMember,
  setTypeEnabled,
  writeNotification,
} from "@/modules/notifications";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 008, T016: a member removed or leaving gets nothing more, and
// erasing a person removes their notification data for good (AC-6.1,
// AC-6.2; research R10). That the remove and leave actions call
// releaseMember is checked in src/app/removal-callers.test.ts.

const fixtures = new Fixtures();
let anna: TestMember;
let admin: TestMember;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);
const asSystem = <T>(step: Parameters<typeof withSystemTransaction<T>>[0]) =>
  withSystemTransaction(step, fixtures.db);

/** A phone of the member's, straight in the database. */
async function addDevice(member: TestMember): Promise<string> {
  const { rows } = await sql<{ id: string }>`
    insert into notifications.push_subscriptions (house_id, member_id, endpoint, p256dh, auth, label)
    values (${member.houseId}, ${member.memberId},
            ${`https://fcm.googleapis.com/fcm/send/it-${randomUUID()}`},
            ${`B${randomBytes(64).toString("base64url")}`}, ${randomBytes(16).toString("base64url")},
            'Test phone')
    returning id`.execute(fixtures.db);
  return rows[0]!.id;
}

/** "Anna asked you to take" for `member`, about a new task each time. */
const askFrom = (from: TestMember, to: TestMember) =>
  asSystem((tx) =>
    enqueue(tx, {
      houseId: from.houseId,
      recipients: [to.memberId],
      actorMemberId: from.memberId,
      type: "task_asked",
      subject: { type: "task", id: randomUUID() },
      params: { title: "Fix the gate" },
      link: "/tasks",
      actions: ["accept", "decline"],
    }),
  );

type Row = { id: string; sent_at: Date | null; withdrawn_at: Date | null };
async function queueOf(member: TestMember): Promise<Row[]> {
  const { rows } = await sql<Row>`
    select id, sent_at, withdrawn_at from notifications.queue
    where member_id = ${member.memberId} order by created_at`.execute(fixtures.db);
  return rows;
}

async function countOf(table: string, member: TestMember): Promise<number> {
  const { rows } = await sql<{ count: number }>`
    select count(*)::int as count from ${sql.table(table)}
    where member_id = ${member.memberId}`.execute(fixtures.db);
  return rows[0]!.count;
}

beforeAll(async () => {
  requireSupabaseApi();
  anna = await fixtures.houseWithMember("Removal house");
  admin = await fixtures.memberWithLogin(anna.houseId, "admin", "Admin");
});

afterAll(() => fixtures.cleanUp());

describe("removed, leaving and erased members", () => {
  it("008 AC-6.1 a removed or leaving member gets nothing more and their waiting notifications are dropped", async () => {
    for (const leaving of [false, true]) {
      const ben = await fixtures.memberWithLogin(anna.houseId, "adult", "Ben");
      const device = await addDevice(ben);
      await askFrom(anna, ben);
      await askFrom(anna, ben);
      // One already went to his phone.
      const [sent] = await queueOf(ben);
      await sql`update notifications.queue set sent_at = now() where id = ${sent!.id}`.execute(
        fixtures.db,
      );

      if (leaving) {
        await as(ben, async (tx) => {
          await releaseMember(tx, ben.memberId);
          await leaveHouse(tx);
        });
      } else {
        await as(admin, async (tx) => {
          await releaseMember(tx, ben.memberId);
          await removeMember(tx, ben.memberId);
        });
      }

      // The waiting one is dropped; the sent one stays as it was.
      const rows = await queueOf(ben);
      expect(rows.find((row) => row.id === sent!.id)).toMatchObject({ withdrawn_at: null });
      expect(rows.filter((row) => row.id !== sent!.id).every((row) => row.withdrawn_at)).toBe(true);
      // His phone is off.
      const { rows: devices } = await sql<{ deleted_at: Date | null }>`
        select deleted_at from notifications.push_subscriptions where id = ${device}`.execute(
        fixtures.db,
      );
      expect(devices[0]!.deleted_at).not.toBeNull();
      // Nothing new reaches him, and he no longer sees the house's list.
      expect(await askFrom(anna, ben)).toBe(0);
      await expect(as(ben, (tx) => listMine(tx, {}))).rejects.toThrow();
    }
  });

  it("only an admin, or the member themself, releases a member", async () => {
    const dana = await fixtures.memberWithLogin(anna.houseId, "adult", "Dana");
    await askFrom(admin, dana);
    // Anna is an adult, not an admin: refused, and nothing changes.
    await expect(as(anna, (tx) => releaseMember(tx, dana.memberId))).rejects.toMatchObject({
      code: "not-allowed",
    });
    expect((await queueOf(dana)).every((row) => row.withdrawn_at === null)).toBe(true);
    // Another house's admin can't either.
    const other = await fixtures.houseWithMember("Other removal house");
    const otherAdmin = await fixtures.memberWithLogin(other.houseId, "admin", "Other admin");
    await expect(as(otherAdmin, (tx) => releaseMember(tx, dana.memberId))).rejects.toMatchObject({
      code: "not-allowed",
    });
  });

  it("008 AC-6.2 erasing a person removes their notification data for good and others' rows name a deleted member", async () => {
    const erin = await fixtures.memberWithLogin(anna.houseId, "adult", "Erin");
    await addDevice(erin);
    await askFrom(anna, erin);
    await as(erin, (tx) => setTypeEnabled(tx, { type: "going_shopping", enabled: false }));
    await as(erin, (tx) =>
      addQuietPeriod(tx, { startDay: null, startTime: "22:00", endDay: null, endTime: "07:00" }),
    );
    // A delivery of hers.
    const [row] = await queueOf(erin);
    await sql`
      insert into notifications.deliveries (house_id, member_id, queue_id, subscription_id, sent_at)
      select house_id, member_id, ${row!.id}, (select id from notifications.push_subscriptions
                                               where member_id = ${erin.memberId}), now()
      from notifications.queue where id = ${row!.id}`.execute(fixtures.db);
    // Erin commented on Anna's task: Anna's notification quotes her.
    const task = randomUUID();
    await asSystem((tx) =>
      enqueue(tx, {
        houseId: anna.houseId,
        recipients: [anna.memberId],
        actorMemberId: erin.memberId,
        type: "task_comment",
        subject: { type: "task", id: task },
        params: { title: "Fix the gate", comment: "I'll bring my own drill" },
        link: "/tasks",
      }),
    );

    // Only the erasure path erases: a person can't.
    await expect(as(erin, (tx) => eraseMember(tx, erin.memberId))).rejects.toThrow();
    await asSystem((tx) => eraseMember(tx, erin.memberId));

    for (const table of [
      "notifications.push_subscriptions",
      "notifications.queue",
      "notifications.deliveries",
      "notifications.preferences",
      "notifications.quiet_hours",
    ]) {
      expect(await countOf(table, erin), table).toBe(0);
    }
    // Nothing of hers is left in the audit log: no entry of her rows, and
    // no copy of her comment or her device's keys anywhere.
    const { rows: audit } = await sql<{ n: number }>`
      select count(*)::int as n from platform.audit_log
      where table_name like 'notifications.%'
        and (coalesce(after ->> 'member_id', before ->> 'member_id') = ${erin.memberId}
             or after::text like '%drill%' or before::text like '%drill%')`.execute(fixtures.db);
    expect(audit[0]!.n).toBe(0);
    // Anna's notification stays, without the start of the comment.
    const { rows } = await sql<{ actor_member_id: string; params: Record<string, string> }>`
      select actor_member_id, params from notifications.queue
      where member_id = ${anna.memberId} and subject_id = ${task}`.execute(fixtures.db);
    expect(rows[0]!.params).toEqual({ title: "Fix the gate", comment: "" });
    // With her member row gone too, it names a deleted member.
    const written = writeNotification(
      { type: "task_comment", actorMemberId: rows[0]!.actor_member_id, params: rows[0]!.params },
      { language: "en", timeZone: "Asia/Jerusalem", people: new Map() },
    );
    expect(written.title).toContain("Deleted member");
  });
});
