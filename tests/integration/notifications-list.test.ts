import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import {
  countUnread,
  enqueue,
  listMine,
  markAllRead,
  markRead,
  PAGE_SIZE,
  type EnqueueInput,
} from "@/modules/notifications";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 008, T008: the notification list (contracts/notifications-module.md
// `listMine`, `countUnread`, `markRead`, `markAllRead`; AC-2.3, AC-2.5, AC-2.8).

const fixtures = new Fixtures();
let anna: TestMember;
let other: TestMember;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

/** A new adult in Anna's house, so each test starts with an empty list. */
const person = (name: string) => fixtures.memberWithLogin(anna.houseId, "adult", name);

/** "Anna asked you to take <title>", to `recipient`. Answers the notification's id. */
async function asked(recipient: TestMember, title: string): Promise<string> {
  const subject = { type: "task" as const, id: randomUUID() };
  const input: EnqueueInput = {
    houseId: anna.houseId,
    recipients: [recipient.memberId],
    actorMemberId: anna.memberId,
    type: "task_asked",
    subject,
    params: { title },
    link: `/tasks/${subject.id}`,
    actions: ["accept", "decline"],
  };
  await as(anna, (tx) => enqueue(tx, input));
  const { rows } = await sql<{ id: string }>`
    select id from notifications.queue where subject_id = ${subject.id}`.execute(fixtures.db);
  return rows[0]!.id;
}

/**
 * Moves a notification back in time, as if it had been made `days` ago. The
 * audit trigger keeps `created_at`, so this goes past it (test only).
 */
async function age(id: string, days: number) {
  await fixtures.db.transaction().execute(async (trx) => {
    await sql`set local session_replication_role = replica`.execute(trx);
    await sql`update notifications.queue
      set created_at = now() - make_interval(days => ${days})
      where id = ${id}`.execute(trx);
  });
}

beforeAll(async () => {
  requireSupabaseApi();
  anna = await fixtures.houseWithMember("List house");
  other = await fixtures.houseWithMember("Other list house");
});

afterAll(() => fixtures.cleanUp());

describe("the notification list", () => {
  it("008 AC-2.3 the list is newest first with read and unread", async () => {
    const ben = await person("Ben");
    const first = await asked(ben, "Water the plants");
    const second = await asked(ben, "Take out the bins");
    await age(first, 2);
    await age(second, 1);
    await as(ben, (tx) => markRead(tx, first));

    const { notifications, next } = await as(ben, (tx) => listMine(tx));
    expect(notifications.map((each) => [each.id, each.read])).toEqual([
      [second, false],
      [first, true],
    ]);
    expect(next).toBeNull();
    // Written in Ben's language (Hebrew), with the asker's name and the task's title.
    expect(notifications[0]!.title).toContain("List house adult");
    expect(notifications[0]!.title).toContain("ביקש");
    expect(notifications[0]!.body).toContain("Take out the bins");
    expect(notifications[0]!.link).toMatch(/^\/tasks\//);
    expect(await as(ben, countUnread)).toBe(1);
  });

  it("008 AC-2.3 the list comes 30 at a time, the next page after the last", async () => {
    const dana = await person("Dana");
    const ids: string[] = [];
    for (let index = 0; index < PAGE_SIZE + 2; index += 1) {
      const id = await asked(dana, `Task ${index}`);
      await age(id, PAGE_SIZE + 2 - index);
      ids.push(id);
    }
    const page = await as(dana, (tx) => listMine(tx));
    expect(page.notifications).toHaveLength(PAGE_SIZE);
    expect(page.notifications[0]!.id).toBe(ids.at(-1));
    expect(page.next).toBe(page.notifications.at(-1)!.id);
    const rest = await as(dana, (tx) => listMine(tx, { before: page.next }));
    expect(rest.notifications.map((each) => each.id)).toEqual([ids[1], ids[0]]);
    expect(rest.next).toBeNull();
    // The bell shows at most "9+": the count stops at 10.
    expect(await as(dana, countUnread)).toBe(10);
  });

  it("008 AC-2.5 mark all as read clears the count", async () => {
    const eli = await person("Eli");
    await asked(eli, "Feed the cat");
    await asked(eli, "Call the plumber");
    expect(await as(eli, countUnread)).toBe(2);
    expect(await as(eli, markAllRead)).toBe(2);
    expect(await as(eli, countUnread)).toBe(0);
    const { notifications } = await as(eli, (tx) => listMine(tx));
    expect(notifications.every((each) => each.read)).toBe(true);
  });

  it("008 AC-2.8 notifications older than 90 days are not listed", async () => {
    const gal = await person("Gal");
    const old = await asked(gal, "Old task");
    const recent = await asked(gal, "Recent task");
    await age(old, 91);
    await age(recent, 89);
    const { notifications } = await as(gal, (tx) => listMine(tx));
    expect(notifications.map((each) => each.id)).toEqual([recent]);
    // Not counted on the bell either.
    expect(await as(gal, countUnread)).toBe(1);
  });

  it("someone else's notification can't be marked read", async () => {
    const hila = await person("Hila");
    const id = await asked(hila, "Hila's task");
    const ido = await person("Ido");
    await expect(as(ido, (tx) => markRead(tx, id))).rejects.toMatchObject({ code: "not-found" });
    await expect(as(other, (tx) => markRead(tx, id))).rejects.toMatchObject({
      code: "not-found",
    });
    // Nor listed or counted for anyone else, and still unread for Hila.
    expect((await as(ido, (tx) => listMine(tx))).notifications).toEqual([]);
    expect(await as(hila, countUnread)).toBe(1);
  });
});
