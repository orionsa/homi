import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withSystemTransaction, withUserTransaction, type Transaction } from "@/lib/db/transaction";
import { todayIn } from "@/lib/months";
import {
  addDays,
  answerTask,
  cancelTask,
  createEvent,
  createTask,
  createUpcomingOccurrences,
  deleteEvent,
  deleteTask,
  listForPersonalCalendar,
  markDone,
  personalCalendarFingerprint,
  restoreTask,
  takeTask,
  TaskError,
  undoDone,
  updateEvent,
  updateTask,
  zonedMoment,
  type PersonalCalendarThing,
} from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

/**
 * What belongs in an adult's own calendar (spec 013, T003; research R3).
 * Every change goes through the module's real commands, and `changed` checks
 * after each one that the fingerprint changed exactly when the list did.
 */

const ZONE = "Asia/Jerusalem";
const fixtures = new Fixtures();
const today = todayIn(ZONE);
const day = (count: number) => addDays(today, count);

let dana: TestMember;
let yossi: TestMember;

const as = <T>(member: TestMember, step: (tx: Transaction) => Promise<T>) =>
  withUserTransaction(member.user, step, fixtures.db);
const listOf = (member: TestMember, { from = today, keep = [] as string[] } = {}) =>
  as(member, (tx) => listForPersonalCalendar(tx, { from, keep }));
const fingerprintOf = (member: TestMember, { from = today, keep = [] as string[] } = {}) =>
  as(member, (tx) => personalCalendarFingerprint(tx, { from, keep }));
const idsOf = async (member: TestMember, options?: { from?: string; keep?: string[] }) =>
  (await listOf(member, options)).map((thing) => thing.id);

/** Runs a change, and checks both adults' fingerprints against their lists. */
async function changed<T>(change: () => Promise<T>): Promise<T> {
  const look = () =>
    Promise.all(
      [dana, yossi].map(async (member) => ({
        list: JSON.stringify(await listOf(member)),
        fingerprint: await fingerprintOf(member),
      })),
    );
  const before = await look();
  const result = await change();
  const after = await look();
  for (const index of [0, 1]) {
    expect(after[index]!.fingerprint !== before[index]!.fingerprint, "fingerprint and list").toBe(
      after[index]!.list !== before[index]!.list,
    );
  }
  return result;
}

const appointment = (
  by: TestMember,
  assignee: TestMember | null,
  { date = day(3), ...more }: { date?: string; [field: string]: unknown } = {},
) =>
  changed(() =>
    as(by, (tx) =>
      createTask(tx, {
        type: "appointment",
        title: "Dentist",
        date,
        startTime: "16:00",
        assigneeId: assignee?.memberId ?? null,
        ...more,
      } as never),
    ),
  );
const accept = (member: TestMember, id: string) =>
  changed(() =>
    as(member, (tx) => answerTask(tx, id, { answer: "accept", seenStatus: "waiting" })),
  );

beforeAll(async () => {
  requireSupabaseApi();
  dana = await fixtures.houseWithMember("Personal calendar house");
  yossi = await fixtures.memberWithLogin(dana.houseId, "adult", "Yossi");
});
afterAll(() => fixtures.cleanUp());

describe("appointments", () => {
  it("013 AC-3.1 an appointment is in the list once self-assigned, taken from the pool or accepted", async () => {
    const own = await appointment(dana, dana, { location: "12 Herzl St", endTime: "16:45" });
    const found = (await listOf(dana)).find((thing) => thing.id === own);
    expect(found).toEqual({
      source: "task",
      id: own,
      title: "Dentist",
      location: "12 Herzl St",
      savedAt: expect.any(Date),
      time: {
        startsAt: zonedMoment(day(3), "16:00", ZONE),
        endsAt: zonedMoment(day(3), "16:45", ZONE),
      },
    } satisfies PersonalCalendarThing);

    const pooled = await appointment(yossi, null);
    expect(await idsOf(dana)).not.toContain(pooled);
    await changed(() => as(dana, (tx) => takeTask(tx, pooled)));
    expect(await idsOf(dana)).toContain(pooled);

    const asked = await appointment(yossi, dana);
    await accept(dana, asked);
    expect(await idsOf(dana)).toContain(asked);
    // Never in the other adult's.
    const others = await idsOf(yossi);
    for (const id of [own, pooled, asked]) expect(others).not.toContain(id);
  });

  it("013 AC-3.2 an appointment that is waiting or declined isn't in it", async () => {
    const asked = await appointment(yossi, dana);
    expect(await idsOf(dana)).not.toContain(asked);
    await changed(() =>
      as(dana, (tx) => answerTask(tx, asked, { answer: "decline", seenStatus: "waiting" })),
    );
    expect(await idsOf(dana)).not.toContain(asked);
    expect(await idsOf(yossi)).not.toContain(asked);
  });

  it("013 AC-3.4 an appointment reassigned, returned, cancelled, deleted or turned into a to-do isn't in it", async () => {
    const leaving: [string, (id: string) => (tx: Transaction) => Promise<unknown>][] = [
      [
        "reassigned",
        (id) => (tx) => updateTask(tx, id, { assigneeId: yossi.memberId, seenStatus: "accepted" }),
      ],
      [
        "returned",
        (id) => (tx) => updateTask(tx, id, { assigneeId: null, seenStatus: "accepted" }),
      ],
      ["cancelled", (id) => (tx) => cancelTask(tx, id, { seenStatus: "accepted" })],
      ["deleted", (id) => (tx) => deleteTask(tx, id)],
      ["a to-do", (id) => (tx) => updateTask(tx, id, { type: "todo", confirmDrop: true })],
    ];
    for (const [name, leave] of leaving) {
      const id = await appointment(dana, dana);
      expect(await idsOf(dana), name).toContain(id);
      await changed(() => as(dana, leave(id)));
      expect(await idsOf(dana), name).not.toContain(id);
      // Nor when it already has an entry: that's how the entry leaves.
      expect(await idsOf(dana, { keep: [id] }), name).not.toContain(id);
      expect(await idsOf(yossi), name).not.toContain(id);
    }
    // Back once it's restored (AC-3.9).
    const id = await appointment(dana, dana);
    await changed(() => as(dana, (tx) => deleteTask(tx, id)));
    await changed(() => as(dana, (tx) => restoreTask(tx, id)));
    expect((await idsOf(dana)).filter((each) => each === id)).toHaveLength(1);
  });

  it("013 AC-3.5 a done appointment stays, if it was accepted before", async () => {
    const own = await appointment(dana, dana);
    await changed(() => as(yossi, (tx) => markDone(tx, own, { seenStatus: "accepted" })));
    expect(await idsOf(dana)).toContain(own);
    await changed(() => as(dana, (tx) => undoDone(tx, own)));
    expect(await idsOf(dana)).toContain(own);

    const unanswered = await appointment(yossi, dana);
    await changed(() => as(yossi, (tx) => markDone(tx, unanswered, { seenStatus: "waiting" })));
    expect(await idsOf(dana)).not.toContain(unanswered);
  });

  it("a to-do is never in it, with a due date or as a renewal", async () => {
    const todo = await changed(() =>
      as(dana, (tx) =>
        createTask(tx, { title: "Pay rent", dueOn: day(2), assigneeId: dana.memberId }),
      ),
    );
    expect(await idsOf(dana, { keep: [todo] })).not.toContain(todo);
    // As a document's renewal task is marked (spec 010).
    await sql`update tasks.tasks set renewal_kind = 'renew', renewal_document_id = ${randomUUID()}
      where id = ${todo}`.execute(fixtures.db);
    expect(await idsOf(dana, { keep: [todo] })).not.toContain(todo);
  });
});

describe("events", () => {
  const event = (participants: TestMember[], more: Record<string, unknown> = {}) =>
    changed(() =>
      as(yossi, (tx) =>
        createEvent(tx, {
          kind: "all_day",
          title: "Sports day",
          date: day(5),
          participants: participants.map((member) => member.memberId),
          ...more,
        } as never),
      ),
    );

  it("013 AC-3.6 an event is in the list for its participants only", async () => {
    const kid = await fixtures.kidIn(dana.houseId, "Noa");
    const id = await event([dana], { participants: [dana.memberId, kid], guests: ["Grandma"] });
    expect(await idsOf(dana)).toContain(id);
    expect(await idsOf(yossi)).not.toContain(id);

    const save = (participants: string[]) =>
      changed(() =>
        as(yossi, (tx) =>
          updateEvent(tx, id, { kind: "all_day", title: "Sports day", date: day(5), participants }),
        ),
      );
    await save([yossi.memberId, dana.memberId]);
    expect(await idsOf(yossi)).toContain(id);
    await save([yossi.memberId]);
    expect(await idsOf(dana, { keep: [id] })).not.toContain(id);
    await changed(() => as(dana, (tx) => deleteEvent(tx, id)));
    expect(await idsOf(yossi, { keep: [id] })).not.toContain(id);
  });

  it("each kind of event has its times or its days", async () => {
    const slot = await event([dana], { kind: "slot", startTime: "18:00", location: "The park" });
    const allDay = await event([dana]);
    const several = await event([dana], { kind: "days", startOn: day(6), endOn: day(9) });
    const found = new Map((await listOf(dana)).map((thing) => [thing.id, thing]));
    expect(found.get(slot)).toMatchObject({
      source: "event",
      location: "The park",
      time: { startsAt: zonedMoment(day(5), "18:00", ZONE), endsAt: null },
    });
    expect(found.get(allDay)!.time).toEqual({ firstDay: day(5), lastDay: day(5) });
    expect(found.get(several)!.time).toEqual({ firstDay: day(6), lastDay: day(9) });
  });
});

describe("from which day (AC-1.4)", () => {
  it("013 AC-1.4 the list holds what ends today or later in house time, and an event still going on", async () => {
    const yesterday = await appointment(dana, dana, { date: day(-1) });
    const todays = await appointment(dana, dana, { date: today });
    // 23:30 in the house: already tomorrow or still today elsewhere, but its day is what counts.
    const late = await appointment(dana, dana, { date: day(-1), startTime: "23:30" });
    const early = await appointment(dana, dana, { date: today, startTime: "00:15" });
    const going = await as(dana, (tx) =>
      createEvent(tx, {
        kind: "days",
        title: "Vacation",
        startOn: day(-3),
        endOn: today,
        participants: [dana.memberId],
      }),
    );
    const over = await as(dana, (tx) =>
      createEvent(tx, {
        kind: "days",
        title: "Trip",
        startOn: day(-3),
        endOn: day(-1),
        participants: [dana.memberId],
      }),
    );
    const ids = await idsOf(dana);
    for (const id of [todays, early, going]) expect(ids).toContain(id);
    for (const id of [yesterday, late, over]) expect(ids).not.toContain(id);
    // The day someone connected, later on: what was in it then still is.
    expect(await idsOf(dana, { from: day(-1) })).toEqual(
      expect.arrayContaining([yesterday, late, over, todays, early, going]),
    );
  });

  it("an appointment moved to a past date stays when it already has an entry", async () => {
    const id = await appointment(dana, dana);
    const kept = { keep: [id] };
    const before = await fingerprintOf(dana, kept);
    await changed(() => as(dana, (tx) => updateTask(tx, id, { date: day(-10) })));
    expect(await idsOf(dana)).not.toContain(id);
    const moved = (await listOf(dana, kept)).find((thing) => thing.id === id);
    expect(moved?.time).toMatchObject({ startsAt: zonedMoment(day(-10), "16:00", ZONE) });
    expect(await fingerprintOf(dana, kept)).not.toBe(before);
  });
});

describe("repeating appointments", () => {
  const daily = (by: TestMember, more: Record<string, unknown>) =>
    changed(() =>
      as(by, (tx) =>
        createTask(tx, {
          type: "appointment",
          title: "Physio",
          date: today,
          startTime: "09:00",
          repeat: { frequency: "daily", startsOn: today, endCount: 6 },
          ...more,
        } as never),
      ),
    );
  const occurrencesOf = async (id: string) =>
    (
      await sql<{ id: string; assignee_id: string }>`
        select id, assignee_id from tasks.tasks where deleted_at is null and series_id =
          (select series_id from tasks.tasks where id = ${id}) order by occurs_on`.execute(
        fixtures.db,
      )
    ).rows;

  it("013 AC-3.7 each occurrence the adult owns is in it, and with rotation only their own turns", async () => {
    const own = await occurrencesOf(await daily(dana, { assigneeId: dana.memberId }));
    expect(own).toHaveLength(6);
    expect(await idsOf(dana)).toEqual(expect.arrayContaining(own.map((each) => each.id)));

    const first = await daily(dana, { rotation: [dana.memberId, yossi.memberId] });
    await accept(yossi, (await occurrencesOf(first))[1]!.id);
    const turns = await occurrencesOf(first);
    for (const member of [dana, yossi]) {
      const ids = await idsOf(member);
      const seen = turns.filter((turn) => ids.includes(turn.id));
      expect(seen.length).toBeGreaterThan(0);
      expect(new Set(seen.map((turn) => turn.assignee_id))).toEqual(new Set([member.memberId]));
    }
  });

  it("013 AC-3.7 new occurrences are in it as Homi makes them", async () => {
    const first = await daily(dana, {
      assigneeId: dana.memberId,
      repeat: { frequency: "daily", startsOn: today },
    });
    const before = (await occurrencesOf(first)).length;
    const next = new Date(Date.now() + 2 * 86_400_000);
    await changed(() =>
      withSystemTransaction((tx) => createUpcomingOccurrences(tx, next), fixtures.db),
    );
    const after = await occurrencesOf(first);
    expect(after.length).toBe(before + 2);
    expect(await idsOf(dana)).toEqual(expect.arrayContaining(after.map((each) => each.id)));
    await as(dana, (tx) => deleteTask(tx, first, "later"));
  });

  it("013 AC-3.8 changing just this one, and from now on, changes exactly those occurrences", async () => {
    const occurrences = await occurrencesOf(await daily(dana, { assigneeId: dana.memberId }));
    const titles = async () => {
      const list = new Map((await listOf(dana)).map((thing) => [thing.id, thing.title]));
      return (await occurrencesOf(occurrences[0]!.id)).length === 0
        ? []
        : occurrences.map((each) => list.get(each.id) ?? null);
    };
    await changed(() =>
      as(dana, (tx) => updateTask(tx, occurrences[1]!.id, { title: "Just this" }, "one")),
    );
    await changed(() =>
      as(dana, (tx) => updateTask(tx, occurrences[4]!.id, { title: "From now on" }, "later")),
    );
    expect(await titles()).toEqual([
      "Physio",
      "Just this",
      "Physio",
      "Physio",
      "From now on",
      "From now on",
    ]);
    await changed(() => as(dana, (tx) => deleteTask(tx, occurrences[2]!.id, "one")));
    expect((await titles())[2]).toBeNull();
  });
});

describe("the fingerprint", () => {
  it("is the same when nothing in the list changed, and follows the house's time zone", async () => {
    const before = await fingerprintOf(dana);
    expect(before).toMatch(/^[0-9a-f]{64}$/);
    expect(await fingerprintOf(dana)).toBe(before);
    // Someone else's appointment, and a to-do.
    await as(yossi, (tx) =>
      createTask(tx, {
        type: "appointment",
        title: "Garage",
        date: day(1),
        startTime: "08:00",
        assigneeId: yossi.memberId,
      }),
    );
    await as(dana, (tx) => createTask(tx, { title: "Buy bulbs", assigneeId: dana.memberId }));
    expect(await fingerprintOf(dana)).toBe(before);
    // A connection with other settings gives the same answer.
    const elsewhere = await as(dana, async (tx) => {
      await sql`select set_config('TimeZone', 'America/New_York', true), set_config('DateStyle', 'SQL, DMY', true)`.execute(
        tx,
      );
      return personalCalendarFingerprint(tx, { from: today, keep: [] });
    });
    expect(elsewhere).toBe(before);

    const zoneOf = (zone: string) =>
      sql`update identity.houses set time_zone = ${zone} where id = ${dana.houseId}`.execute(
        fixtures.db,
      );
    await zoneOf("Europe/Athens");
    try {
      expect(await fingerprintOf(dana)).not.toBe(before);
    } finally {
      await zoneOf(ZONE);
    }
  });

  it("any save changes it, even with the same words, so an entry changed in Google is put back", async () => {
    const id = await appointment(dana, dana, { title: "Haircut" });
    const before = await fingerprintOf(dana);
    await changed(() => as(dana, (tx) => updateTask(tx, id, { description: "Short this time" })));
    expect(await fingerprintOf(dana)).not.toBe(before);
  });
});

describe("who gets nothing", () => {
  it("an outsider sees none of it, and someone without a house, removed, or of a deleted house is refused", async () => {
    const id = await appointment(dana, dana);
    const outsider = await fixtures.houseWithMember("Another personal calendar house");
    expect(await listOf(outsider, { from: "2000-01-01", keep: [id] })).toEqual([]);

    const removed = await fixtures.removedMemberWithLogin(dana.houseId, "Removed");
    const nobody = await fixtures.loginWithoutHouse();
    const deleted = await fixtures.houseWithMember("A deleted personal calendar house");
    await sql`update identity.houses set deleted_at = now() where id = ${deleted.houseId}`.execute(
      fixtures.db,
    );
    for (const user of [removed.user, nobody, deleted.user]) {
      for (const read of [listForPersonalCalendar, personalCalendarFingerprint]) {
        await expect(
          withUserTransaction(
            user,
            (tx): Promise<unknown> => read(tx, { from: today, keep: [id] }),
            fixtures.db,
          ),
        ).rejects.toEqual(new TaskError("not-allowed"));
      }
    }
  });
});
