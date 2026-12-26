import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withSystemTransaction, withUserTransaction } from "@/lib/db/transaction";
import {
  addQuietPeriod,
  enqueue,
  getMySettings,
  listMine,
  removeQuietPeriod,
  setTypeEnabled,
} from "@/modules/notifications";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 008, T015: a person's own settings: types on or off, and quiet
// periods (AC-5.1 – AC-5.3; contracts/notifications-module.md). How they
// change sending is in notifications-enqueue.test.ts and
// notifications-send.test.ts.

const fixtures = new Fixtures();
let anna: TestMember;
let ben: TestMember;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

const settingsOf = (member: TestMember) => as(member, (tx) => getMySettings(tx, null));

/** "Anna is going shopping" for Ben; answers when its phone notification may go. */
async function goingShopping(): Promise<Date | null> {
  const trip = randomUUID();
  await withSystemTransaction(
    (tx) =>
      enqueue(tx, {
        houseId: anna.houseId,
        recipients: [ben.memberId],
        actorMemberId: anna.memberId,
        type: "going_shopping",
        subject: { type: "trip", id: trip },
        params: { list: null, main: true, madeOn: "2026-12-01" },
        link: "/shopping",
        actions: ["open_list"],
      }),
    fixtures.db,
  );
  const { rows } = await sql<{ deliver_after: Date | null }>`
    select deliver_after from notifications.queue where subject_id = ${trip}`.execute(fixtures.db);
  return rows[0]!.deliver_after;
}

beforeAll(async () => {
  requireSupabaseApi();
  anna = await fixtures.houseWithMember("Settings house");
  ben = await fixtures.memberWithLogin(anna.houseId, "adult", "Ben");
});

afterAll(() => fixtures.cleanUp());

describe("personal notification settings", () => {
  it("008 AC-5.1 each type can be turned off and on, starting on", async () => {
    expect((await settingsOf(ben)).typesOff).toEqual([]);
    expect(await goingShopping()).not.toBeNull();

    await as(ben, (tx) => setTypeEnabled(tx, { type: "going_shopping", enabled: false }));
    expect((await settingsOf(ben)).typesOff).toEqual(["going_shopping"]);
    // AC-5.2: still made (in the list), but never pushed.
    expect(await goingShopping()).toBeNull();
    // Only Ben's: Anna's are all on.
    expect((await settingsOf(anna)).typesOff).toEqual([]);

    await as(ben, (tx) => setTypeEnabled(tx, { type: "going_shopping", enabled: true }));
    expect((await settingsOf(ben)).typesOff).toEqual([]);
    expect(await goingShopping()).not.toBeNull();
    // "test" and "summary" have no setting.
    await expect(
      as(ben, (tx) => setTypeEnabled(tx, { type: "test", enabled: false })),
    ).rejects.toThrow();
  });

  it("011 AC-4.4 013 AC-5.5 Google Sheets export and Google Calendar can be turned off and still show in the list", async () => {
    const types = [
      ["sheets_export_failed", "spreadsheet", "/money/export"],
      ["calendar_sync_stopped", "calendar", "/profile/google-calendar"],
    ] as const;
    for (const [type, about, link] of types) {
      /** Tells Ben, as Homi does when it goes wrong; answers when it may be sent. */
      const goneWrong = async () => {
        const id = randomUUID();
        const added = await withSystemTransaction(
          (tx) =>
            enqueue(tx, {
              houseId: anna.houseId,
              recipients: [ben.memberId],
              type,
              subject: { type: about, id },
              params: {},
              link,
            }),
          fixtures.db,
        );
        expect(added).toBe(1);
        const { rows } = await sql<{ deliver_after: Date | null }>`
          select deliver_after from notifications.queue where subject_id = ${id}`.execute(
          fixtures.db,
        );
        return rows[0]!.deliver_after;
      };
      expect(await goneWrong()).not.toBeNull();
      await as(ben, (tx) => setTypeEnabled(tx, { type, enabled: false }));
      expect((await settingsOf(ben)).typesOff).toEqual([type]);
      expect(await goneWrong()).toBeNull();
      // Both are in Ben's list, and none in Anna's.
      const listed = async (member: TestMember) =>
        (await as(member, (tx) => listMine(tx))).notifications.filter((item) => item.type === type)
          .length;
      expect(await listed(ben)).toBe(2);
      expect(await listed(anna)).toBe(0);
      await as(ben, (tx) => setTypeEnabled(tx, { type, enabled: true }));
    }
  });

  it("008 AC-5.3 quiet periods are added and removed, at most 10", async () => {
    const night = await as(ben, (tx) =>
      addQuietPeriod(tx, { startDay: null, startTime: "22:00", endDay: null, endTime: "07:00" }),
    );
    const weekend = await as(ben, (tx) =>
      addQuietPeriod(tx, { startDay: 5, startTime: "14:00", endDay: 6, endTime: "20:00" }),
    );
    expect((await settingsOf(ben)).quietPeriods).toEqual([
      { id: night, startDay: null, startTime: "22:00", endDay: null, endTime: "07:00" },
      { id: weekend, startDay: 5, startTime: "14:00", endDay: 6, endTime: "20:00" },
    ]);
    // No length, or one day without the other: refused.
    await expect(
      as(ben, (tx) =>
        addQuietPeriod(tx, { startDay: null, startTime: "09:00", endDay: null, endTime: "09:00" }),
      ),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      as(ben, (tx) =>
        addQuietPeriod(tx, { startDay: 1, startTime: "09:00", endDay: null, endTime: "10:00" }),
      ),
    ).rejects.toMatchObject({ code: "invalid" });

    // Up to 10, and an 11th is refused.
    for (let hour = 10; hour < 18; hour += 1) {
      await as(ben, (tx) =>
        addQuietPeriod(tx, {
          startDay: 2,
          startTime: `${hour}:00`,
          endDay: 2,
          endTime: `${hour}:30`,
        }),
      );
    }
    expect((await settingsOf(ben)).quietPeriods).toHaveLength(10);
    await expect(
      as(ben, (tx) =>
        addQuietPeriod(tx, { startDay: 3, startTime: "10:00", endDay: 3, endTime: "11:00" }),
      ),
    ).rejects.toMatchObject({ code: "invalid" });

    await as(ben, (tx) => removeQuietPeriod(tx, weekend));
    expect((await settingsOf(ben)).quietPeriods.map((period) => period.id)).not.toContain(weekend);
    expect((await settingsOf(ben)).quietPeriods).toHaveLength(9);
  });

  it("another member's settings can't be changed", async () => {
    const mine = await as(ben, (tx) =>
      addQuietPeriod(tx, { startDay: 4, startTime: "06:00", endDay: 4, endTime: "07:00" }),
    );
    await expect(as(anna, (tx) => removeQuietPeriod(tx, mine))).rejects.toMatchObject({
      code: "not-found",
    });
    expect((await settingsOf(ben)).quietPeriods.map((period) => period.id)).toContain(mine);
    // Nor seen: Anna's settings show none of Ben's.
    expect((await settingsOf(anna)).quietPeriods).toEqual([]);
    // Nor written straight past the module: the own-member rule refuses it.
    await expect(
      as(anna, (tx) =>
        tx
          .insertInto("notifications.preferences")
          .values({
            house_id: anna.houseId,
            member_id: ben.memberId,
            type: "task_comment",
            enabled: false,
          })
          .execute(),
      ),
    ).rejects.toThrow();
  });
});
