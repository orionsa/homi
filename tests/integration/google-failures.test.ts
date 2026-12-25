import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { monthOf, todayIn } from "@/lib/months";
import { updateExpense } from "@/modules/finance";
import { listMine } from "@/modules/notifications";

import type { FakeGoogle } from "../fakes/google-server";
import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { night, startGoogleWorld, type GoogleWorld, type MoneyMember } from "./google-world";

/**
 * A copy that can't be updated (spec 011, T012; research R9's table): when it
 * stops, when it tries again, and who is told.
 */

const fixtures = new Fixtures();
const T = monthOf(todayIn("Asia/Jerusalem"));
let world: GoogleWorld;
let fake: FakeGoogle;

const keptHouse = (name: string) => world.keptHouse(name, T);
/** What this person was told about their copy. */
const toldOf = async (member: TestMember) =>
  (await world.as(member.user, (tx) => listMine(tx))).notifications.filter(
    (each) => each.type === "sheets_export_failed",
  );
const spreadsheetOf = async (member: TestMember) =>
  (
    await sql<{
      keep_up_to_date: boolean;
      last_result: string;
      failed_nights: number;
      stopped_at: Date | null;
    }>`
      select keep_up_to_date, last_result, failed_nights, stopped_at from google.spreadsheets
      where member_id = ${member.memberId} order by created_at desc limit 1`.execute(fixtures.db)
  ).rows[0];
/** A time zone where it's between 04:00 and 05:00 at this moment. */
function fourInTheMorning(now: Date): string {
  const ahead = (4 - now.getUTCHours() + 24) % 24;
  // "Etc/GMT-3" is three hours ahead of UTC; there are 14 ahead and 12 behind.
  return ahead <= 14 ? `Etc/GMT-${ahead}` : `Etc/GMT+${24 - ahead}`;
}
/** The job as it really runs: every hour of a night. */
async function wholeNight(count: number, member: TestMember): Promise<void> {
  for (const time of ["02:45", "03:45", "04:45", "05:45"]) {
    await world.runJob(night(count, time), [member]);
  }
}

beforeAll(async () => {
  requireSupabaseApi();
  world = await startGoogleWorld(fixtures);
  fake = world.fake;
});
afterAll(async () => {
  await fake.close();
  await fixtures.cleanUp();
});
beforeEach(() => {
  fake.setMode("ok");
  for (const level of ["info", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation(() => undefined);
  }
});

describe("a copy that can't be updated (spec 011, User Story 4)", () => {
  it("011 AC-4.1 a deleted or trashed spreadsheet stops the copy and tells the adult once", async () => {
    const lose = {
      Trashed: (id: string) => fake.trash(id),
      Deleted: (id: string) => fake.remove(id),
    };
    for (const [how, take] of Object.entries(lose)) {
      const member = await keptHouse(`${how} house`);
      const other = await fixtures.memberWithLogin(member.houseId, "admin", "The other adult");
      const file = world.filesOf(member)[0]!;
      take(file.id);
      const before = structuredClone(file);
      await wholeNight(1, member);
      await wholeNight(2, member);
      expect(file, how).toEqual(before);
      expect(await spreadsheetOf(member), how).toEqual({
        keep_up_to_date: false,
        last_result: "gone",
        failed_nights: 0,
        stopped_at: night(1),
      });
      expect(await world.refreshesOf(member), how).toMatchObject([{ result: "gone" }]);
      expect(await toldOf(member), how).toMatchObject([{ link: "/money/export" }]);
      expect(await toldOf(other), how).toEqual([]);
      // Still connected: only the spreadsheet is missing.
      expect(await world.screenOf(member.user), how).toMatchObject({
        connected: { email: world.accountOf(member) },
        latest: { keepUpToDate: false, lastResult: "gone", stoppedAt: night(1) },
      });
    }
  });

  it("011 AC-4.2 withdrawn access stops the copy, forgets the token and tells the adult once", async () => {
    const member = await keptHouse("Withdrawn copy house");
    fake.withdraw(world.accountOf(member));
    await wholeNight(1, member);
    await wholeNight(2, member);
    expect(await spreadsheetOf(member)).toMatchObject({
      keep_up_to_date: false,
      last_result: "access_lost",
      stopped_at: night(1),
    });
    expect(await world.refreshesOf(member)).toMatchObject([
      { result: "access_lost", error_code: "invalid_grant" },
    ]);
    expect(await toldOf(member)).toHaveLength(1);
    expect(await world.screenOf(member.user)).toMatchObject({ connected: null, accessLost: true });
    const { rows } = await sql<{ secret: Buffer | null }>`
      select t.secret from google.drive_tokens t
      join google.drive_connections c on c.id = t.connection_id
      where c.member_id = ${member.memberId}`.execute(fixtures.db);
    expect(rows).toEqual([{ secret: null }]);
  });

  it("011 AC-4.3 two failed nights say nothing, the third tells the adult once, and it stays on", async () => {
    const member = await keptHouse("Busy nights house");
    fake.setMode("busy");
    for (const [count, told] of [
      [1, 0],
      [2, 0],
      [3, 1],
      [4, 1],
      [5, 1],
    ] as const) {
      await wholeNight(count, member);
      expect(await toldOf(member), `night ${count}`).toHaveLength(told);
      expect(await spreadsheetOf(member), `night ${count}`).toEqual({
        keep_up_to_date: true,
        last_result: "temporary_failure",
        failed_nights: Math.min(count, 3),
        stopped_at: null,
      });
    }
    // A night that works starts the count again.
    fake.setMode("ok");
    await wholeNight(6, member);
    expect(await spreadsheetOf(member)).toMatchObject({ last_result: "ok", failed_nights: 0 });
    fake.setMode("busy");
    for (const count of [7, 8]) await wholeNight(count, member);
    expect(await toldOf(member)).toHaveLength(1);
    await wholeNight(9, member);
    expect(await toldOf(member)).toHaveLength(2);
  });

  it("011 AC-4.3 a full Drive, a fault and a mistyped year count as failed nights", async () => {
    const full = await keptHouse("Full Drive house");
    fake.failNextWrite({ status: 403, reason: "storageQuotaExceeded" });
    await world.runJob(night(1), [full]);
    expect(await world.refreshesOf(full)).toMatchObject([{ error_code: "storage_quota_exceeded" }]);
    expect(await spreadsheetOf(full)).toMatchObject({ keep_up_to_date: true, failed_nights: 1 });
    await world.runJob(night(2), [full], {
      client: {
        ...world.client,
        fileState: async () => {
          throw new TypeError("A fault of Homi's own");
        },
      },
    });
    expect(await spreadsheetOf(full)).toMatchObject({ keep_up_to_date: true, failed_nights: 2 });
    await world.spend(full, "0026-03");
    await world.runJob(night(3), [full]);
    expect(await spreadsheetOf(full)).toMatchObject({ keep_up_to_date: true, failed_nights: 3 });
    expect(await toldOf(full)).toHaveLength(1);
  });

  /** The server stopped in the middle of the last refresh: the run never said how it ended. */
  async function cutOffLast(member: TestMember): Promise<void> {
    await sql`
      update google.export_runs
      set result = 'running', error_code = null, months = null, finished_at = null,
        started_at = now() - interval '1 day'
      where id = (select id from google.export_runs
                  where member_id = ${member.memberId} and kind = 'refresh'
                  order by created_at desc limit 1)`.execute(fixtures.db);
    await sql`
      update google.spreadsheets set last_refreshed_at = now() - interval '2 days'
      where member_id = ${member.memberId}`.execute(fixtures.db);
  }

  it("011 AC-4.3 a refresh that's cut off counts that same night, so the third one tells the adult", async () => {
    const member = await keptHouse("Cut off nights house");
    // 03:00 was over an hour ago there, so the next hour's run has nothing due.
    await sql`update identity.houses set time_zone = ${fourInTheMorning(new Date())}
              where id = ${member.houseId}`.execute(fixtures.db);
    await sql`
      update google.spreadsheets set last_refreshed_at = now() - interval '2 days'
      where member_id = ${member.memberId}`.execute(fixtures.db);
    for (const nights of [1, 2, 3]) {
      await world.runJob(new Date(), [member]);
      expect(await world.refreshesOf(member)).toHaveLength(nights);
      await cutOffLast(member);
      // What the refresh had saved by then is undone too.
      await sql`
        update google.spreadsheets set failed_nights = ${nights - 1}
        where member_id = ${member.memberId}`.execute(fixtures.db);
      // The next hour's run: it only counts.
      await sql`
        update google.export_runs set started_at = now() - interval '11 minutes'
        where member_id = ${member.memberId} and result = 'running'`.execute(fixtures.db);
      await world.runJob(new Date(), [member]);
      expect(await spreadsheetOf(member), `night ${nights}`).toMatchObject({
        keep_up_to_date: true,
        last_result: "temporary_failure",
        failed_nights: nights,
      });
      expect(await toldOf(member), `night ${nights}`).toHaveLength(nights === 3 ? 1 : 0);
      await sql`
        update google.export_runs set started_at = started_at - interval '2 days'
        where member_id = ${member.memberId}`.execute(fixtures.db);
    }
  });

  it("011 AC-4.3 a cut-off refresh still counts when an export comes first", async () => {
    const member = await keptHouse("Cut off then export house");
    await world.runJob(night(1), [member]);
    await cutOffLast(member);
    fake.setMode("busy");
    await world.exportNow(member.user);
    expect(await spreadsheetOf(member)).toMatchObject({ keep_up_to_date: true, failed_nights: 1 });
    expect(await world.refreshesOf(member)).toMatchObject([
      { result: "failed", error_code: "cut_off" },
    ]);
  });

  it("011 AC-4.2 lost access that Export now finds stops the copy and tells the adult too", async () => {
    const member = await keptHouse("Export finds it house");
    fake.withdraw(world.accountOf(member));
    await world.exportNow(member.user);
    expect(await spreadsheetOf(member)).toMatchObject({
      keep_up_to_date: false,
      last_result: "access_lost",
    });
    expect((await spreadsheetOf(member))!.stopped_at).not.toBeNull();
    expect(await toldOf(member)).toHaveLength(1);
    expect(await world.screenOf(member.user)).toMatchObject({ connected: null, accessLost: true });

    // Without a kept copy there's nothing to tell: the screen says it.
    const other = await world.houseWithMoney("Nothing kept house", T);
    fake.withdraw(world.accountOf(other));
    await world.exportNow(other.user);
    expect(await toldOf(other)).toEqual([]);
  });

  it("the screen tells a nightly refresh from an export", async () => {
    const member = await keptHouse("Which one house");
    const seen: unknown[] = [];
    const looking = {
      ...world.client,
      accessToken: async (token: string) => {
        const { running, updating } = await world.screenOf(member.user);
        seen.push({ running, updating });
        return world.client.accessToken(token);
      },
    };
    // The real time, since the screen goes by it.
    await sql`
      update google.spreadsheets set last_refreshed_at = now() - interval '3 days'
      where member_id = ${member.memberId}`.execute(fixtures.db);
    const now = new Date();
    await sql`update identity.houses set time_zone = ${fourInTheMorning(now)}
              where id = ${member.houseId}`.execute(fixtures.db);
    await world.runJob(now, [member], { client: looking });
    await world.finish(await world.start(member.user), member.user, looking);
    expect(seen).toEqual([
      { running: true, updating: true },
      { running: true, updating: false },
    ]);
  });

  it("a waiting notification is taken back when it's turned on again, or a new export is made", async () => {
    // Quiet all week, so it waits instead of being sent.
    const waitingOf = async (member: TestMember) =>
      (
        await sql<{ count: number }>`
          select count(*)::int as count from notifications.queue
          where member_id = ${member.memberId} and type = 'sheets_export_failed'
            and withdrawn_at is null and sent_at is null`.execute(fixtures.db)
      ).rows[0]!.count;
    const trashed = async (name: string): Promise<MoneyMember> => {
      const member = await keptHouse(name);
      fake.trash(world.filesOf(member)[0]!.id);
      await world.runJob(night(1), [member]);
      expect(await waitingOf(member)).toBe(1);
      return member;
    };
    const again = await trashed("Turned on again house");
    await world.keep(again, true);
    expect(await waitingOf(again)).toBe(0);
    expect(await spreadsheetOf(again)).toMatchObject({ keep_up_to_date: true, stopped_at: null });

    const exported = await trashed("Exported again house");
    await world.exportNow(exported.user);
    expect(await waitingOf(exported)).toBe(0);
    // Both stay in the list, as every notification does.
    expect(await toldOf(exported)).toHaveLength(1);
  });

  it("a copy turned off during the refresh that fails is left off, and nobody is told", async () => {
    const member = await keptHouse("Off meanwhile house");
    fake.trash(world.filesOf(member)[0]!.id);
    await world.runJob(night(1), [member], {
      client: {
        ...world.client,
        accessToken: async (token) => {
          await world.keep(member, false);
          return world.client.accessToken(token);
        },
      },
    });
    expect(await spreadsheetOf(member)).toMatchObject({ keep_up_to_date: false, stopped_at: null });
    expect(await toldOf(member)).toEqual([]);
  });

  it("the notification is saved with the failure, or neither is", async () => {
    const member = await keptHouse("Together house");
    fake.trash(world.filesOf(member)[0]!.id);
    // The queue refuses the row, as it would if the database failed just then.
    const refuse = (on: boolean) =>
      (on
        ? sql`alter table notifications.queue add constraint test_refusal
              check (type <> 'sheets_export_failed') not valid`
        : sql`alter table notifications.queue drop constraint if exists test_refusal`
      ).execute(fixtures.db);
    await refuse(true);
    try {
      await world.runJob(night(1), [member]);
    } finally {
      await refuse(false);
    }
    expect(await spreadsheetOf(member)).toMatchObject({
      keep_up_to_date: true,
      last_result: "ok",
      stopped_at: null,
    });
    expect(await toldOf(member)).toEqual([]);
  });

  it("a mistyped year that's corrected in time tells nobody", async () => {
    const member = await keptHouse("Corrected year house");
    const typo = await world.spend(member, "0026-03");
    for (const count of [1, 2]) await wholeNight(count, member);
    expect(await spreadsheetOf(member)).toMatchObject({ failed_nights: 2 });
    await world.as(member.user, (tx) => updateExpense(tx, typo, { paidOn: `${T}-01` }));
    await wholeNight(3, member);
    expect(await spreadsheetOf(member)).toMatchObject({ failed_nights: 0, last_result: "ok" });
    expect(await toldOf(member)).toEqual([]);
  });
});
