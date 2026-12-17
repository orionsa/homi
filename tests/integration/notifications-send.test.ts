import { randomBytes, randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { withSystemTransaction } from "@/lib/db/transaction";
import { notificationsSendJob } from "@/lib/jobs/notificationsSend";
import { FakePushService } from "@/lib/push/fake";
import { enqueue, sendDue, type EnqueueInput } from "@/modules/notifications";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 008, T004: sending phone notifications through a fake push service
// (research R4; contracts/notifications-module.md `sendDue`).

const fixtures = new Fixtures();
let anna: TestMember;

/** A new adult in Anna's house, so each test has its own person and devices. */
const person = (name: string) => fixtures.memberWithLogin(anna.houseId, "adult", name);

/** A device for a person, saved the way registering one would. */
async function device(member: TestMember): Promise<{ id: string; endpoint: string }> {
  const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
  const { rows } = await sql<{ id: string }>`
    insert into notifications.push_subscriptions (house_id, member_id, endpoint, p256dh, auth, label)
    values (${member.houseId}, ${member.memberId}, ${endpoint},
            ${randomBytes(65).toString("base64url")}, ${randomBytes(16).toString("base64url")}, 'Android')
    returning id`.execute(fixtures.db);
  return { id: rows[0]!.id, endpoint };
}

/** "Anna asked you to take", due now, for one person. Answers the row's id. */
async function notify(member: TestMember, extra: Partial<EnqueueInput> = {}): Promise<string> {
  const subject = { type: "task" as const, id: randomUUID() };
  await withSystemTransaction(
    (tx) =>
      enqueue(tx, {
        houseId: member.houseId,
        recipients: [member.memberId],
        actorMemberId: anna.memberId,
        type: "task_asked",
        subject,
        params: { title: "Take out the bins" },
        link: "/tasks",
        actions: ["accept", "decline"],
        ...extra,
      }),
    fixtures.db,
  );
  const { rows } = await sql<{ id: string }>`
    select id from notifications.queue where subject_id = ${subject.id}`.execute(fixtures.db);
  return rows[0]!.id;
}

async function row(id: string) {
  const { rows } = await sql<{ sent_at: Date | null; deleted_at: Date | null }>`
    select sent_at, deleted_at from notifications.queue where id = ${id}`.execute(fixtures.db);
  return rows[0]!;
}

/** Moves a row's planned retry, and its hold, to now: as if the wait had passed. */
async function retryNow(queueId: string) {
  await sql`update notifications.deliveries set next_attempt_at = now() - interval '1 second'
    where queue_id = ${queueId} and next_attempt_at is not null`.execute(fixtures.db);
  await sql`update notifications.queue set claimed_until = null where id = ${queueId}`.execute(
    fixtures.db,
  );
}

const send = (member: TestMember, fake: FakePushService) =>
  sendDue(fixtures.db, { memberId: member.memberId, push: fake.push });

beforeAll(async () => {
  requireSupabaseApi();
  anna = await fixtures.houseWithMember("Sending house");
});

afterAll(() => fixtures.cleanUp());

describe("sending phone notifications", () => {
  it("008 AC-1.7 a device the push service says is gone is dropped and the others still get it", async () => {
    const ben = await person("Ben");
    const phone = await device(ben);
    const laptop = await device(ben);
    const id = await notify(ben);
    const fake = new FakePushService();
    fake.answer(phone.endpoint, 410);

    expect(await send(ben, fake)).toEqual({ claimed: 1, attempted: 2, pushed: 1 });
    expect(fake.to(laptop.endpoint)).toHaveLength(1);
    const { rows } = await sql<{ id: string; deleted_at: Date | null; failed_at: Date | null }>`
      select id, deleted_at, failed_at from notifications.push_subscriptions
      where member_id = ${ben.memberId} order by created_at`.execute(fixtures.db);
    const gone = rows.find((each) => each.id === phone.id)!;
    expect(gone.deleted_at).not.toBeNull();
    expect(gone.failed_at).not.toBeNull();
    expect(rows.find((each) => each.id === laptop.id)!.deleted_at).toBeNull();
    expect((await row(id)).sent_at).not.toBeNull();

    // The gone device gets nothing more.
    await notify(ben);
    const later = new FakePushService();
    await send(ben, later);
    expect(later.to(phone.endpoint)).toEqual([]);
    expect(later.to(laptop.endpoint)).toHaveLength(1);
  });

  it("008 AC-5.5 more than 3 waiting notifications go out as one summary", async () => {
    const dana = await person("Dana");
    const phone = await device(dana);
    const ids = [];
    for (let i = 0; i < 5; i++) ids.push(await notify(dana));
    const fake = new FakePushService();

    await send(dana, fake);
    const pushes = fake.to(phone.endpoint);
    expect(pushes).toHaveLength(1);
    expect(pushes[0]).toMatchObject({ link: "/notifications", actions: [] });
    expect(pushes[0]!.title).toMatch(/5/);
    // All five are marked sent, and stay in the list.
    for (const id of ids) {
      expect(await row(id)).toMatchObject({ sent_at: expect.any(Date), deleted_at: null });
    }

    // Exactly 3 go out one by one.
    for (let i = 0; i < 3; i++) await notify(dana);
    const three = new FakePushService();
    await send(dana, three);
    expect(three.to(phone.endpoint).map((each) => each.link)).toEqual([
      "/tasks",
      "/tasks",
      "/tasks",
    ]);
  });

  it("008 AC-7.2 the push payload holds only the text, the link, the actions and the id", async () => {
    const eli = await person("Eli");
    const phone = await device(eli);
    const id = await notify(eli);
    const fake = new FakePushService();
    await send(eli, fake);

    const [payload] = fake.to(phone.endpoint);
    expect(Object.keys(payload!).sort()).toEqual(["actions", "body", "id", "link", "title"]);
    expect(payload).toMatchObject({
      id,
      link: "/tasks",
      actions: [
        { action: "accept", title: "אישור" },
        { action: "decline", title: "סירוב" },
      ],
    });
    expect(payload!.body).toContain("Take out the bins");
    // Written in the person's language (Hebrew by default).
    expect(payload!.title).toMatch(/[֐-׿]/);
  });

  it("a failing device is retried on schedule and never sends twice to a device that succeeded", async () => {
    const gil = await person("Gil");
    const busy = await device(gil);
    const fine = await device(gil);
    const id = await notify(gil);
    const fake = new FakePushService();
    fake.answer(busy.endpoint, 503, 201);

    await send(gil, fake);
    expect(fake.to(fine.endpoint)).toHaveLength(1);
    const delivery = async () => {
      const { rows } = await sql<{
        attempts: number;
        next_attempt_at: Date | null;
        last_error: string | null;
      }>`
        select attempts, next_attempt_at, last_error from notifications.deliveries
        where queue_id = ${id} and subscription_id = ${busy.id}`.execute(fixtures.db);
      return rows[0]!;
    };
    const first = await delivery();
    expect(first).toMatchObject({ attempts: 1, last_error: "503 try later" });
    // One minute after the first failure.
    expect(first.next_attempt_at!.getTime() - Date.now()).toBeGreaterThan(30_000);
    expect((await row(id)).sent_at).toBeNull();

    // Before the retry is due nothing is sent again, and the row isn't even
    // taken: it's held until its retry.
    const { rows: held } = await sql<{ claimed_until: Date }>`
      select claimed_until from notifications.queue where id = ${id}`.execute(fixtures.db);
    expect(held[0]!.claimed_until.getTime()).toBe(first.next_attempt_at!.getTime());
    expect((await send(gil, fake)).claimed).toBe(0);
    expect(fake.to(busy.endpoint)).toHaveLength(1);
    expect(fake.to(fine.endpoint)).toHaveLength(1);

    // When it's due, only the failing device gets it again.
    await retryNow(id);
    await send(gil, fake);
    expect(fake.to(busy.endpoint)).toHaveLength(2);
    expect(fake.to(fine.endpoint)).toHaveLength(1);
    expect(await delivery()).toMatchObject({
      attempts: 2,
      next_attempt_at: null,
      last_error: null,
    });
    expect((await row(id)).sent_at).not.toBeNull();
  });

  it("gives up on a device after the last attempt, recording the error", async () => {
    const hila = await person("Hila");
    const phone = await device(hila);
    const id = await notify(hila);
    const fake = new FakePushService();
    fake.answer(phone.endpoint, 500);
    for (let attempt = 0; attempt < 5; attempt++) {
      await retryNow(id);
      await send(hila, fake);
    }
    expect(fake.to(phone.endpoint)).toHaveLength(5);
    const { rows } = await sql<{ attempts: number; last_error: string }>`
      select attempts, last_error from notifications.deliveries where queue_id = ${id}`.execute(
      fixtures.db,
    );
    expect(rows[0]).toEqual({ attempts: 5, last_error: "500 try later" });
    expect((await row(id)).sent_at).not.toBeNull();
    await send(hila, fake);
    expect(fake.to(phone.endpoint)).toHaveLength(5);
  });

  it("two runs at the same moment send each row once", async () => {
    const ido = await person("Ido");
    const phone = await device(ido);
    await notify(ido);
    await notify(ido);
    const fake = new FakePushService();
    await Promise.all([send(ido, fake), send(ido, fake), send(ido, fake)]);
    expect(fake.to(phone.endpoint)).toHaveLength(2);
  });

  it("a rolled-back enqueue sends nothing", async () => {
    const yael = await person("Yael");
    const phone = await device(yael);
    await expect(
      withSystemTransaction(async (tx) => {
        await enqueue(tx, {
          houseId: yael.houseId,
          recipients: [yael.memberId],
          type: "task_asked",
          params: { title: "Never saved" },
          link: "/tasks",
        });
        throw new Error("the change failed");
      }, fixtures.db),
    ).rejects.toThrow("the change failed");
    const fake = new FakePushService();
    expect(await send(yael, fake)).toEqual({ claimed: 0, attempted: 0, pushed: 0 });
    expect(fake.to(phone.endpoint)).toEqual([]);
  });

  it("a notification whose values its text can't use doesn't hold up the others", async () => {
    const omer = await person("Omer");
    const phone = await device(omer);
    // Written straight into the table, as a bug or older code could have.
    const { rows } = await sql<{ id: string }>`
      insert into notifications.queue (house_id, member_id, type, link, params, deliver_after)
      values (${omer.houseId}, ${omer.memberId}, 'task_asked', '/tasks', '{}', now() - interval '1 minute')
      returning id`.execute(fixtures.db);
    const good = await notify(omer);
    const fake = new FakePushService();
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await send(omer, fake);
    } finally {
      quiet.mockRestore();
    }
    expect(fake.to(phone.endpoint).map((each) => each.id)).toEqual([good]);
    // Finished without a push, still in the list.
    expect(await row(rows[0]!.id)).toMatchObject({ sent_at: expect.any(Date), deleted_at: null });
  });

  it("a person without a device has their notification finished, still in the list", async () => {
    const noam = await person("Noam");
    const id = await notify(noam);
    expect(await send(noam, new FakePushService())).toEqual({
      claimed: 1,
      attempted: 0,
      pushed: 0,
    });
    expect(await row(id)).toMatchObject({ sent_at: expect.any(Date), deleted_at: null });
  });
});

describe("the notifications-send job", () => {
  it("in production with the switch off it sends nothing; elsewhere it sends what's due", async () => {
    const { rows } = await sql<{ enabled: boolean }>`
      select enabled_in_production as enabled from platform.release_switches
      where feature = 'notifications'`.execute(fixtures.db);
    expect(rows[0]?.enabled).toBe(false);
    const tal = await person("Tal");
    const phone = await device(tal);
    const id = await notify(tal);
    const fake = new FakePushService();

    await notificationsSendJob(
      () => "production",
      () => fake.push,
    ).ownTransactions(fixtures.db);
    expect(fake.to(phone.endpoint)).toEqual([]);
    expect((await row(id)).sent_at).toBeNull();

    await notificationsSendJob(
      () => "test",
      () => fake.push,
    ).ownTransactions(fixtures.db);
    expect(fake.to(phone.endpoint)).toHaveLength(1);
    expect((await row(id)).sent_at).not.toBeNull();
  });
});
