import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { withUserTransaction, type SignedInUser, type Transaction } from "@/lib/db/transaction";
import { PHOTOS_BUCKET } from "@/lib/photos/paths";
import * as tasks from "@/modules/tasks";
import { TaskError } from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, signIn, type TestMember } from "./fixtures";

// Spec 007, T021 (AC-10.1, AC-10.2; SC-005, SC-006): every tasks command and
// query of contracts/tasks-module.md, tried as an admin and an adult of the
// house (all succeed), as a member of another house (nothing found, nothing
// changed), as a newcomer and a removed member (all refused), and with no
// session at all (the database shows nothing). Then the audit log: every
// change is there with who made it, when, and the values before and after.
// The daily job (`createUpcomingOccurrences`) has no caller; it is tested in
// tasks-series.test.ts.

const fixtures = new Fixtures();
let admin: TestMember;
let adult: TestMember;
let otherHouse: TestMember;
let removed: TestMember;
let newcomer: SignedInUser;
const storage = new Map<string, SupabaseClient>();

const as = <R>(user: SignedInUser, step: (tx: Transaction) => Promise<R>) =>
  withUserTransaction(user, step, fixtures.db);
const webp = () => new Blob([new Uint8Array(1000)], { type: "image/webp" });
const today = () => new Date().toISOString().slice(0, 10);

async function storageOf(member: TestMember): Promise<SupabaseClient> {
  if (!storage.has(member.memberId)) {
    const token = await signIn(member);
    storage.set(
      member.memberId,
      createClient(inject("supabaseUrl"), inject("anonKey"), {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      }),
    );
  }
  return storage.get(member.memberId)!;
}

/** One of everything in the house, made for `by` (with `other`, the house's other adult): the ids every check uses. */
type Records = {
  task: string;
  waiting: string;
  occurrence: string;
  later: string;
  event: string;
  comment: string;
  photo: string;
};

async function recordsIn(by: TestMember, other: TestMember): Promise<Records> {
  const task = await as(by.user, (tx) => tasks.createTask(tx, { title: "Fix the gate" }));
  const waiting = await as(other.user, (tx) =>
    tasks.createTask(tx, { title: "Call the plumber", assigneeId: by.memberId }),
  );
  const occurrence = await as(by.user, (tx) =>
    tasks.createTask(tx, {
      title: "Water the plants",
      dueOn: today(),
      assigneeId: by.memberId,
      repeat: { frequency: "daily", interval: 1, startsOn: today() },
    }),
  );
  const rows = await fixtures.db
    .selectFrom("tasks.tasks")
    .select(["id"])
    .where("series_id", "=", (eb) =>
      eb.selectFrom("tasks.tasks").select("series_id").where("id", "=", occurrence),
    )
    .orderBy("occurs_on")
    .execute();
  const later = rows[3]!.id;
  const event = await as(by.user, (tx) =>
    tasks.createEvent(tx, { kind: "all_day", title: "Sports day", date: "2030-03-02" }),
  );
  const comment = await as(by.user, (tx) => tasks.addComment(tx, task, { body: "On it" }));
  const photo = await as(by.user, async (tx) =>
    tasks.addPhoto(tx, { taskId: task }, webp(), await storageOf(by)),
  );
  return { task, waiting, occurrence, later, event, comment, photo };
}

/** Every read of one record, by name. */
const reads: Record<string, (tx: Transaction, r: Records) => Promise<unknown>> = {
  getTask: (tx, r) => tasks.getTask(tx, r.task),
  getOccurrence: (tx, r) => tasks.getTask(tx, r.occurrence),
  getEvent: (tx, r) => tasks.getEvent(tx, r.event),
};

/** Every list, which for another house must never contain these records. */
const lists: Record<string, (tx: Transaction, r: Records) => Promise<unknown>> = {
  ...Object.fromEntries(
    tasks.TASK_VIEWS.map((view) => [
      `listTasks ${view}`,
      (tx: Transaction) => tasks.listTasks(tx, view),
    ]),
  ),
  listWaitingForMe: (tx) => tasks.listWaitingForMe(tx),
  countWaitingForMe: (tx) => tasks.countWaitingForMe(tx),
  getCalendar: (tx) => tasks.getCalendar(tx, today(), tasks.addDays(today(), 41)),
  getCalendarLater: (tx) => tasks.getCalendar(tx, "2030-03-01", "2030-04-10"),
  listForPersonalCalendar: (tx, r) =>
    tasks.listForPersonalCalendar(tx, { from: "2000-01-01", keep: Object.values(r) }),
  personalCalendarFingerprint: (tx, r) =>
    tasks.personalCalendarFingerprint(tx, { from: "2000-01-01", keep: Object.values(r) }),
  listEvents: (tx) => tasks.listEvents(tx, { past: false }),
  listPastEvents: (tx) => tasks.listEvents(tx, { past: true }),
  listDeletedTasks: (tx) => tasks.listDeletedTasks(tx),
  listDeletedEvents: (tx) => tasks.listDeletedEvents(tx),
  getTaskForExpense: (tx, r) => tasks.getTaskForExpense(tx, r.task),
};

/**
 * Every change, in an order that works when run by the adult the records
 * were made for (each one valid after the ones before it).
 */
const changes: [string, (tx: Transaction, r: Records, by: TestMember) => Promise<unknown>][] = [
  ["takeTask", (tx, r) => tasks.takeTask(tx, r.task)],
  ["updateTask", (tx, r) => tasks.updateTask(tx, r.task, { title: "Fix the gate today" })],
  ["markDone", (tx, r) => tasks.markDone(tx, r.task, { seenStatus: "accepted" })],
  ["undoDone", (tx, r) => tasks.undoDone(tx, r.task)],
  ["cancelTask", (tx, r) => tasks.cancelTask(tx, r.task, { seenStatus: "accepted" })],
  ["deleteTask", (tx, r) => tasks.deleteTask(tx, r.task)],
  ["restoreTask", (tx, r) => tasks.restoreTask(tx, r.task)],
  [
    "answerTask",
    (tx, r) => tasks.answerTask(tx, r.waiting, { answer: "accept", seenStatus: "waiting" }),
  ],
  [
    "updateTask just this one",
    (tx, r) => tasks.updateTask(tx, r.occurrence, { title: "Water the ferns" }, "one"),
  ],
  [
    "updateTask from now on",
    (tx, r) => tasks.updateTask(tx, r.later, { title: "Water the garden" }, "later"),
  ],
  ["deleteTask just this one", (tx, r) => tasks.deleteTask(tx, r.occurrence, "one")],
  ["restoreTask just this one", (tx, r) => tasks.restoreTask(tx, r.occurrence)],
  ["deleteTask from now on", (tx, r) => tasks.deleteTask(tx, r.later, "later")],
  ["restoreTask from now on", (tx, r) => tasks.restoreTask(tx, r.later)],
  ["updateComment", (tx, r) => tasks.updateComment(tx, r.comment, { body: "On it now" })],
  ["deleteComment", (tx, r) => tasks.deleteComment(tx, r.comment)],
  ["removePhoto", (tx, r) => tasks.removePhoto(tx, r.photo)],
  ["restorePhoto", (tx, r) => tasks.restorePhoto(tx, r.photo)],
  [
    "updateEvent",
    (tx, r) =>
      tasks.updateEvent(tx, r.event, { kind: "all_day", title: "Field day", date: "2030-03-03" }),
  ],
  ["deleteEvent", (tx, r) => tasks.deleteEvent(tx, r.event)],
  ["restoreEvent", (tx, r) => tasks.restoreEvent(tx, r.event)],
  ["addComment", (tx, r) => tasks.addComment(tx, r.task, { body: "Done soon" })],
  [
    "addPhoto",
    async (tx, r, by) => tasks.addPhoto(tx, { taskId: r.task }, webp(), await storageOf(by)),
  ],
];

/** Changes that make something new: for another house they may only touch its own house. */
const creates: [string, (tx: Transaction) => Promise<unknown>][] = [
  ["createTask", (tx) => tasks.createTask(tx, { title: "Buy bulbs" })],
  [
    "createTask repeating",
    (tx) =>
      tasks.createTask(tx, {
        title: "Sweep the yard",
        dueOn: today(),
        repeat: { frequency: "weekly", interval: 1, weekdays: [5], startsOn: today() },
      }),
  ],
  [
    "createEvent",
    (tx) => tasks.createEvent(tx, { kind: "all_day", title: "Fair", date: "2030-04-04" }),
  ],
];

/** A fingerprint of every whole row of a house's tasks, to prove nothing changed. */
async function fingerprint(houseId: string): Promise<string> {
  const { rows } = await sql<{ t: string }>`
    select string_agg(t, '|' order by t) as t from (
      select 't' || to_jsonb(x)::text as t from tasks.tasks x where house_id = ${houseId}
      union all select 's' || to_jsonb(x)::text from tasks.series x where house_id = ${houseId}
      union all select 'r' || to_jsonb(x)::text from tasks.series_rotation x where house_id = ${houseId}
      union all select 'a' || to_jsonb(x)::text from tasks.series_acceptances x where house_id = ${houseId}
      union all select 'c' || to_jsonb(x)::text from tasks.comments x where house_id = ${houseId}
      union all select 'e' || to_jsonb(x)::text from tasks.events x where house_id = ${houseId}
      union all select 'p' || to_jsonb(x)::text from tasks.task_photos x where house_id = ${houseId}
      union all select 'q' || to_jsonb(x)::text from tasks.event_photos x where house_id = ${houseId}
    ) everything`.execute(fixtures.db);
  return rows[0]?.t ?? "";
}

const codeOf = (error: unknown) => (error instanceof TaskError ? error.code : String(error));

let records: Records;

beforeAll(async () => {
  requireSupabaseApi();
  admin = await fixtures.houseWithMember("Tasks access house");
  await sql`update identity.members set role = 'admin' where id = ${admin.memberId}`.execute(
    fixtures.db,
  );
  adult = await fixtures.memberWithLogin(admin.houseId, "adult", "Tasks access adult");
  otherHouse = await fixtures.houseWithMember("Other tasks access house");
  removed = await fixtures.removedMemberWithLogin(admin.houseId, "Removed from tasks");
  newcomer = await fixtures.loginWithoutHouse();
  records = await recordsIn(admin, adult);
});

afterAll(async () => {
  // Test files are removed with full access (members may never delete one).
  const service = createClient(inject("supabaseUrl"), inject("serviceRoleKey"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const stored = await sql<{ name: string }>`
    select name from storage.objects
    where bucket_id = 'photos' and (name like ${`${admin.houseId}/%`} or name like ${`${otherHouse.houseId}/%`})`.execute(
    fixtures.db,
  );
  if (stored.rows.length > 0) {
    await service.storage.from(PHOTOS_BUCKET).remove(stored.rows.map((row) => row.name));
  }
  await fixtures.cleanUp();
});

describe("who can do what with tasks and events", () => {
  it("007 AC-10.1 every tasks action is refused outside the house's active adults", async () => {
    // The house's admin and adult: everything works.
    for (const [person, partner] of [
      [adult, admin],
      [admin, adult],
    ] as const) {
      const own = await recordsIn(person, partner);
      for (const [name, read] of Object.entries(reads)) {
        await expect(
          as(person.user, (tx) => read(tx, own)),
          name,
        ).resolves.toBeDefined();
      }
      for (const [name, list] of Object.entries(lists)) {
        await expect(
          as(person.user, (tx) => list(tx, own)).then(() => "ok"),
          name,
        ).resolves.toBe("ok");
      }
      for (const [name, change] of changes) {
        await expect(
          as(person.user, (tx) => change(tx, own, person)).then(() => "ok", codeOf),
          name,
        ).resolves.toBe("ok");
      }
      for (const [name, create] of creates) {
        await expect(
          as(person.user, (tx) => create(tx)).then(() => "ok", codeOf),
          name,
        ).resolves.toBe("ok");
      }
    }

    // Another house: nothing found, nothing returned, nothing changed.
    const before = await fingerprint(admin.houseId);
    for (const [name, read] of Object.entries(reads)) {
      await expect(
        as(otherHouse.user, (tx) => read(tx, records)),
        name,
      ).rejects.toEqual(new TaskError("not-found"));
    }
    const ids = Object.values(records);
    for (const [name, list] of Object.entries(lists)) {
      const seen = JSON.stringify(await as(otherHouse.user, (tx) => list(tx, records)));
      for (const id of ids) expect(seen.includes(id), `${name} shows ${id}`).toBe(false);
    }
    expect(await as(otherHouse.user, (tx) => tasks.getTaskForExpense(tx, records.task))).toBe(null);
    for (const [name, change] of changes) {
      const result = await as(otherHouse.user, (tx) => change(tx, records, otherHouse)).then(
        () => "done",
        codeOf,
      );
      expect(["not-found", "invalid"], `${name}: ${result}`).toContain(result);
    }
    // Choosing House A's adult, or releasing them, never reaches House A.
    const assigned = await as(otherHouse.user, (tx) =>
      tasks.createTask(tx, { title: "Borrowed", assigneeId: adult.memberId }),
    ).then(() => "done", codeOf);
    expect(["not-found", "not-adult", "invalid"]).toContain(assigned);
    await as(otherHouse.user, (tx) => tasks.releaseMemberTasks(tx, adult.memberId));
    // Anything new lands in one's own house.
    const own = await as(otherHouse.user, (tx) => tasks.createTask(tx, { title: "Mine" }));
    const { rows: placed } = await sql<{ house_id: string }>`
      select house_id from tasks.tasks where id = ${own}`.execute(fixtures.db);
    expect(placed).toEqual([{ house_id: otherHouse.houseId }]);
    expect(await fingerprint(admin.houseId)).toBe(before);

    // Newcomers and removed members: refused everything.
    const refused = new TaskError("not-allowed");
    for (const user of [newcomer, removed.user]) {
      for (const [name, read] of Object.entries(reads)) {
        await expect(
          as(user, (tx) => read(tx, records)),
          name,
        ).rejects.toEqual(refused);
      }
      for (const [name, list] of Object.entries(lists)) {
        await expect(
          as(user, (tx) => list(tx, records)),
          name,
        ).rejects.toEqual(refused);
      }
      for (const [name, change] of changes) {
        await expect(
          as(user, (tx) => change(tx, records, admin)),
          name,
        ).rejects.toEqual(refused);
      }
      for (const [name, create] of creates) {
        await expect(
          as(user, (tx) => create(tx)),
          name,
        ).rejects.toEqual(refused);
      }
      await expect(as(user, (tx) => tasks.releaseMemberTasks(tx, adult.memberId))).rejects.toEqual(
        refused,
      );
    }
    expect(await fingerprint(admin.houseId)).toBe(before);

    // Signed out: the database itself shows nothing of any house.
    const seen: number[] = [];
    for (const table of [
      "tasks.tasks",
      "tasks.series",
      "tasks.comments",
      "tasks.events",
      "tasks.task_photos",
      "tasks.event_photos",
    ]) {
      // Each in its own transaction: a refused read ends the transaction it's in.
      seen.push(
        await fixtures.db
          .transaction()
          .execute(async (tx) => {
            await sql`set local role anon`.execute(tx);
            const { rows } = await sql<{ n: number }>`
              select count(*)::int as n from ${sql.table(table)}`.execute(tx);
            return rows[0]!.n;
          })
          .catch(() => 0),
      );
    }
    expect(seen).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("007 AC-10.2 every tasks change is in the audit log", async () => {
    const person = await fixtures.memberWithLogin(admin.houseId, "adult", "Audited tasks adult");
    const since = new Date(Date.now() - 1000);
    const own = await recordsIn(person, admin);
    for (const [, change] of changes) {
      await as(person.user, (tx) => change(tx, own, person));
    }
    for (const [, create] of creates) await as(person.user, (tx) => create(tx));
    const until = new Date(Date.now() + 1000);
    const { rows } = await sql<{
      table_name: string;
      action: string;
      actors: string[];
      first: Date;
      last: Date;
    }>`
      select table_name, action,
        array_agg(distinct coalesce(actor_member_id::text, 'none')) as actors,
        min(at) as first, max(at) as last
      from platform.audit_log
      where house_id = ${admin.houseId} and table_name like 'tasks.%' and at >= ${since}
        and actor_member_id = ${person.memberId}
      group by table_name, action`.execute(fixtures.db);
    const seen = new Set(rows.map((row) => `${row.table_name} ${row.action}`));
    for (const row of rows) {
      expect(new Date(row.first).getTime()).toBeGreaterThanOrEqual(since.getTime());
      expect(new Date(row.last).getTime()).toBeLessThanOrEqual(until.getTime());
    }
    for (const expected of [
      "tasks.tasks insert",
      "tasks.tasks update",
      "tasks.tasks soft_delete",
      "tasks.tasks restore",
      "tasks.series insert",
      "tasks.series update",
      "tasks.series soft_delete",
      "tasks.series restore",
      "tasks.series_acceptances insert",
      "tasks.comments insert",
      "tasks.comments update",
      "tasks.comments soft_delete",
      "tasks.task_photos insert",
      "tasks.task_photos soft_delete",
      "tasks.task_photos restore",
      "tasks.events insert",
      "tasks.events update",
      "tasks.events soft_delete",
      "tasks.events restore",
    ]) {
      expect(seen.has(expected), expected).toBe(true);
    }
    // With what changed: the title, before and after.
    const { rows: title } = await sql<{ before: { title: string }; after: { title: string } }>`
      select before, after from platform.audit_log
      where table_name = 'tasks.tasks' and row_id = ${own.task} and action = 'update'
        and (after ->> 'title') = 'Fix the gate today'
      limit 1`.execute(fixtures.db);
    expect(title[0]).toMatchObject({
      before: { title: "Fix the gate" },
      after: { title: "Fix the gate today" },
    });
  });
});
