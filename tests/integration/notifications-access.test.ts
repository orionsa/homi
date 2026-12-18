import { randomBytes, randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  withSystemTransaction,
  withUserTransaction,
  type SignedInUser,
  type Transaction,
} from "@/lib/db/transaction";
import * as notifications from "@/modules/notifications";
import { NotificationError } from "@/modules/notifications";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 008, T017 (AC-7.1, AC-7.3, AC-3.11; SC-007): every notifications
// command and query a person calls (contracts/notifications-module.md), tried
// as the person themself (all work), as another member of the same house and
// a member of another house (nothing of the person's found, nothing
// changed), as a newcomer and a removed member (all refused), and with no
// session at all (the database shows nothing). Then the audit log: every
// change is there, and only its person reads it. The functions other modules
// and jobs call (enqueue, withdraw, releaseMember, eraseMember, sendDue) take
// explicit ids and are tested in their own files; enqueue's house check is
// AC-3.11 below.

const fixtures = new Fixtures();
let anna: TestMember;
let ben: TestMember;
let otherHouse: TestMember;
let removed: TestMember;
let newcomer: SignedInUser;

const as = <R>(user: SignedInUser, step: (tx: Transaction) => Promise<R>) =>
  withUserTransaction(user, step, fixtures.db);
const asSystem = <R>(step: (tx: Transaction) => Promise<R>) =>
  withSystemTransaction(step, fixtures.db);

/** A browser's subscription, made up at run time (never key-shaped text in the repository). */
const browser = () => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
  keys: {
    p256dh: `B${randomBytes(64).toString("base64url")}`,
    auth: randomBytes(16).toString("base64url"),
  },
  userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/131.0 Mobile Safari/537.36",
});

/** A person's own rows: a device, a notification and a quiet period. */
type Records = { device: string; notification: string; period: string };

async function recordsOf(person: TestMember, from: TestMember): Promise<Records> {
  const device = await as(person.user, (tx) => notifications.registerDevice(tx, browser()));
  const subject = randomUUID();
  await asSystem((tx) =>
    notifications.enqueue(tx, {
      houseId: person.houseId,
      recipients: [person.memberId],
      actorMemberId: from.memberId,
      type: "task_asked",
      subject: { type: "task", id: subject },
      params: { title: "Fix the gate" },
      link: `/tasks/${subject}`,
      actions: ["accept", "decline"],
    }),
  );
  const { rows } = await sql<{ id: string }>`
    select id from notifications.queue
    where member_id = ${person.memberId} and subject_id = ${subject}`.execute(fixtures.db);
  const period = await as(person.user, (tx) =>
    notifications.addQuietPeriod(tx, {
      startDay: null,
      startTime: "22:00",
      endDay: null,
      endTime: "07:00",
    }),
  );
  return { device, notification: rows[0]!.id, period };
}

/** What a person reads: for anyone else, none of `r`'s person's rows may show. */
const reads: Record<string, (tx: Transaction, r: Records) => Promise<unknown>> = {
  listMine: (tx) => notifications.listMine(tx, {}),
  countUnread: (tx) => notifications.countUnread(tx),
  getMySettings: (tx, r) => notifications.getMySettings(tx, r.device),
  getForAction: (tx, r) => notifications.getForAction(tx, r.notification),
};

/** Every change a person makes to their own rows, in an order that works for their own. */
const changes: [string, (tx: Transaction, r: Records) => Promise<unknown>][] = [
  ["markRead", (tx, r) => notifications.markRead(tx, r.notification)],
  ["sendTest", (tx, r) => notifications.sendTest(tx, r.device)],
  ["removeDevice", (tx, r) => notifications.removeDevice(tx, r.device)],
  ["removeQuietPeriod", (tx, r) => notifications.removeQuietPeriod(tx, r.period)],
];

/** Changes that make something new or touch only the caller's own rows. */
const own: [string, (tx: Transaction) => Promise<unknown>][] = [
  ["registerDevice", (tx) => notifications.registerDevice(tx, browser())],
  [
    "setTypeEnabled",
    (tx) => notifications.setTypeEnabled(tx, { type: "going_shopping", enabled: false }),
  ],
  [
    "addQuietPeriod",
    (tx) =>
      notifications.addQuietPeriod(tx, {
        startDay: 5,
        startTime: "14:00",
        endDay: 6,
        endTime: "20:00",
      }),
  ],
  ["markAllRead", (tx) => notifications.markAllRead(tx)],
];

/** A fingerprint of every whole row of a person's notifications data, to prove nothing changed. */
async function fingerprint(member: TestMember): Promise<string> {
  const { rows } = await sql<{ t: string }>`
    select string_agg(t, '|' order by t) as t from (
      select 'd' || to_jsonb(x)::text as t from notifications.push_subscriptions x where member_id = ${member.memberId}
      union all select 'q' || to_jsonb(x)::text from notifications.queue x where member_id = ${member.memberId}
      union all select 'v' || to_jsonb(x)::text from notifications.deliveries x where member_id = ${member.memberId}
      union all select 'p' || to_jsonb(x)::text from notifications.preferences x where member_id = ${member.memberId}
      union all select 'h' || to_jsonb(x)::text from notifications.quiet_hours x where member_id = ${member.memberId}
    ) everything`.execute(fixtures.db);
  return rows[0]?.t ?? "";
}

const TABLES = [
  "notifications.push_subscriptions",
  "notifications.queue",
  "notifications.deliveries",
  "notifications.preferences",
  "notifications.quiet_hours",
];

const codeOf = (error: unknown) =>
  error instanceof NotificationError ? error.code : String(error);

beforeAll(async () => {
  requireSupabaseApi();
  anna = await fixtures.houseWithMember("Notifications access house");
  ben = await fixtures.memberWithLogin(anna.houseId, "admin", "Notifications access admin");
  otherHouse = await fixtures.houseWithMember("Other notifications access house");
  removed = await fixtures.removedMemberWithLogin(anna.houseId, "Removed from notifications");
  newcomer = await fixtures.loginWithoutHouse();
});

afterAll(() => fixtures.cleanUp());

describe("who can do what with notifications", () => {
  it("008 AC-7.1 every notifications action is refused for anyone but the person", async () => {
    // The person themself: everything works.
    const mine = await recordsOf(anna, ben);
    for (const [name, read] of Object.entries(reads)) {
      await expect(
        as(anna.user, (tx) => read(tx, mine)).then(() => "ok"),
        name,
      ).resolves.toBe("ok");
    }
    expect(
      await as(anna.user, (tx) => notifications.getForAction(tx, mine.notification)),
    ).toMatchObject({ id: mine.notification });
    for (const [name, change] of changes) {
      await expect(
        as(anna.user, (tx) => change(tx, mine)).then(() => "ok"),
        name,
      ).resolves.toBe("ok");
    }
    for (const [name, change] of own) {
      await expect(
        as(anna.user, (tx) => change(tx)).then(() => "ok"),
        name,
      ).resolves.toBe("ok");
    }

    // Another adult of the same house (an admin, even) and a member of another
    // house: nothing of Anna's is found, and nothing of hers changes.
    const hers = await recordsOf(anna, ben);
    const before = await fingerprint(anna);
    for (const someone of [ben, otherHouse]) {
      const listed = await as(someone.user, (tx) => notifications.listMine(tx, {}));
      expect(listed.notifications.map((item) => item.id)).not.toContain(hers.notification);
      expect(
        await as(someone.user, (tx) => notifications.getForAction(tx, hers.notification)),
      ).toBe(null);
      expect(
        await as(someone.user, (tx) => notifications.getMySettings(tx, hers.device)),
      ).toMatchObject({ thisDeviceOn: false });
      for (const [name, change] of changes) {
        const code = await as(someone.user, (tx) => change(tx, hers)).then(() => "done", codeOf);
        expect(code, name).toBe("not-found");
      }
      // Their own house's changes touch only their own rows.
      for (const [, change] of own) await as(someone.user, (tx) => change(tx));
      // And straight in the database, none of Anna's rows show.
      for (const table of TABLES) {
        const seen = await as(someone.user, async (tx) => {
          const { rows } = await sql<{ n: number }>`
            select count(*)::int as n from ${sql.table(table)}
            where member_id = ${anna.memberId}`.execute(tx);
          return rows[0]!.n;
        });
        expect(seen, `${table} as ${someone === ben ? "Ben" : "another house"}`).toBe(0);
      }
    }
    expect(await fingerprint(anna)).toBe(before);

    // A newcomer and a removed member: every action is refused.
    for (const outsider of [newcomer, removed.user]) {
      for (const [name, read] of Object.entries(reads)) {
        const code = await as(outsider, (tx) => read(tx, hers)).then(() => "done", codeOf);
        // getForAction answers "nothing" rather than refusing an id it can't find.
        expect(code, name).toMatch(name === "getForAction" ? /done|not-allowed/ : /not-allowed/);
      }
      expect(
        await as(outsider, (tx) => notifications.getForAction(tx, hers.notification)).catch(
          () => null,
        ),
      ).toBe(null);
      for (const [name, change] of [...changes, ...own]) {
        const code = await as(outsider, (tx) =>
          (change as (tx: Transaction, r: Records) => Promise<unknown>)(tx, hers),
        ).then(() => "done", codeOf);
        expect(code, name).toBe("not-allowed");
      }
    }
    expect(await fingerprint(anna)).toBe(before);

    // No session at all: the database shows nothing.
    for (const table of TABLES) {
      const seen = await fixtures.db
        .transaction()
        .execute(async (tx) => {
          await sql`set local role anon`.execute(tx);
          const { rows } = await sql<{ n: number }>`
            select count(*)::int as n from ${sql.table(table)}`.execute(tx);
          return rows[0]!.n;
        })
        .catch(() => 0);
      expect(seen, table).toBe(0);
    }
  });

  it("008 AC-7.3 every notifications change is audited and only its person reads it", async () => {
    const cara = await fixtures.memberWithLogin(anna.houseId, "adult", "Audited notifications");
    const since = new Date(Date.now() - 1000);
    const records = await recordsOf(cara, ben);
    for (const [, change] of changes) await as(cara.user, (tx) => change(tx, records));
    for (const [, change] of own) await as(cara.user, (tx) => change(tx));

    const { rows } = await sql<{ table_name: string; action: string; row_id: string }>`
      select table_name, action, row_id from platform.audit_log
      where house_id = ${anna.houseId} and table_name like 'notifications.%' and at >= ${since}
        and (coalesce(after ->> 'member_id', before ->> 'member_id') = ${cara.memberId}
             or row_id = any(${[records.device, records.notification, records.period]}::uuid[]))`.execute(
      fixtures.db,
    );
    const seen = new Set(rows.map((row) => `${row.table_name} ${row.action}`));
    for (const expected of [
      "notifications.push_subscriptions insert",
      "notifications.push_subscriptions soft_delete",
      "notifications.queue insert",
      "notifications.queue update",
      "notifications.preferences insert",
      "notifications.quiet_hours insert",
      "notifications.quiet_hours soft_delete",
    ]) {
      expect(seen.has(expected), expected).toBe(true);
    }
    const ids = [...new Set(rows.map((row) => row.row_id))];

    // Cara reads her own history; Ben, an admin of the same house, reads none of it.
    const readable = (user: SignedInUser) =>
      as(user, async (tx) => {
        const { rows: visible } = await sql<{ n: number }>`
          select count(*)::int as n from platform.audit_log
          where table_name like 'notifications.%' and row_id = any(${ids}::uuid[])`.execute(tx);
        return visible[0]!.n;
      });
    expect(await readable(cara.user)).toBeGreaterThan(0);
    expect(await readable(ben.user)).toBe(0);
    expect(await readable(otherHouse.user)).toBe(0);
  });

  it("008 AC-3.11 adults are notified only about their own house", async () => {
    // Asked to notify a member of another house and a removed one: only the house's own adult gets it.
    const subject = randomUUID();
    const added = await asSystem((tx) =>
      notifications.enqueue(tx, {
        houseId: anna.houseId,
        recipients: [anna.memberId, otherHouse.memberId, removed.memberId],
        actorMemberId: ben.memberId,
        type: "going_shopping",
        subject: { type: "trip", id: subject },
        params: { list: null, main: true, madeOn: "2026-12-17" },
        link: "/shopping",
      }),
    );
    expect(added).toBe(1);
    const { rows } = await sql<{ member_id: string }>`
      select member_id from notifications.queue where subject_id = ${subject}`.execute(fixtures.db);
    expect(rows.map((row) => row.member_id)).toEqual([anna.memberId]);
    // The other house's adult sees nothing of it.
    const theirs = await as(otherHouse.user, (tx) => notifications.listMine(tx, {}));
    expect(theirs.notifications.every((item) => item.subject?.id !== subject)).toBe(true);
  });
});
