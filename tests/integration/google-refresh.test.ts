import { randomBytes, randomUUID } from "node:crypto";

import { sql } from "kysely";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import type { Env } from "@/lib/env";
import { formatMonth } from "@/lib/format";
import { googleSheetsRefreshJob } from "@/lib/jobs/googleSheetsRefresh";
import { addMonths, lastDayOf, monthOf, todayIn } from "@/lib/months";
import { zonedMoment } from "@/lib/zoned-time";
import {
  addRefund,
  confirmBillPeriod,
  createBill,
  deleteExpense,
  getMonthSummary,
  updateExpense,
} from "@/modules/finance";
import { deleteHouse, restoreHouse } from "@/modules/identity";
import { GoogleError, REFRESH_LIMIT, STOP_STARTING_MS, type GoogleClient } from "@/modules/google";

import { letANightPass } from "../../scripts/google-next-night.ts";
import type { FakeGoogle, FakeSpreadsheet } from "../fakes/google-server";
import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { addDays, night, startGoogleWorld, valuesOf, type GoogleWorld } from "./google-world";

/**
 * The nightly refresh (spec 011, T011): the real commands and client, with
 * the local database, the fake Google, and a clock the tests set.
 */

const fixtures = new Fixtures();
const ZONE = "Asia/Jerusalem";
const today = todayIn(ZONE);
const T = monthOf(today);
let world: GoogleWorld;
let fake: FakeGoogle;

const runJob: GoogleWorld["runJob"] = (at, members, options) => world.runJob(at, members, options);
const keep = (member: TestMember, on: boolean) => world.keep(member, on);
const keptHouse = (name: string, month = T) => world.keptHouse(name, month);
const fileOf = (member: TestMember): FakeSpreadsheet => world.filesOf(member).at(-1)!;
const tabOf = (file: FakeSpreadsheet, title: string) =>
  valuesOf(file.tabs.find((tab) => tab.title === title)!);
const refreshesOf = (member: TestMember) => world.refreshesOf(member);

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

describe("Keep it up to date (spec 011, User Story 3)", () => {
  it("011 AC-3.1 turning it on keeps the latest spreadsheet", async () => {
    const member = await world.houseWithMoney("Keeping house", T);
    await expect(keep(member, true)).rejects.toEqual(new GoogleError("no_spreadsheet"));
    await world.exportNow(member.user);
    await world.exportNow(member.user);
    await keep(member, true);
    const [, latest] = world.filesOf(member);
    const { rows } = await sql<{ google_file_id: string }>`
      select google_file_id from google.spreadsheets
      where member_id = ${member.memberId} and keep_up_to_date`.execute(fixtures.db);
    expect(rows).toEqual([{ google_file_id: latest!.id }]);
    expect((await world.screenOf(member.user)).latest).toMatchObject({ keepUpToDate: true });

    const unconnected = await fixtures.moneyHouse("Unconnected house");
    await expect(keep(unconnected, true)).rejects.toEqual(new GoogleError("not_connected"));
  });

  it("011 AC-3.1 turning it on while an export finishes never leaves an older one kept", async () => {
    const member = await world.houseWithMoney("Racing house", T);
    await world.exportNow(member.user);
    for (let round = 0; round < 5; round++) {
      await Promise.all([world.exportNow(member.user), keep(member, true)]);
      const { rows } = await sql<{ latest: boolean }>`
        select s.created_at = (select max(created_at) from google.spreadsheets
                               where member_id = ${member.memberId}) as latest
        from google.spreadsheets s
        where s.member_id = ${member.memberId} and s.keep_up_to_date`.execute(fixtures.db);
      expect(rows.every((row) => row.latest)).toBe(true);
    }
  });

  it("011 AC-3.9 a new export takes Keep it up to date over, and only the new spreadsheet is refreshed", async () => {
    const member = await keptHouse("Taken over house");
    await world.exportNow(member.user);
    const [first, second] = world.filesOf(member);
    const aboutOf = (file: FakeSpreadsheet) => valuesOf(file.tabs[0]!).at(-1);
    expect(aboutOf(second!)).toEqual(["Keep it up to date", "On"]);
    const keptOf = async () =>
      (
        await sql<{ google_file_id: string }>`
          select google_file_id from google.spreadsheets
          where member_id = ${member.memberId} and keep_up_to_date`.execute(fixtures.db)
      ).rows.map((row) => row.google_file_id);
    expect(await keptOf()).toEqual([second!.id]);
    const before = structuredClone([first, second]);
    await runJob(night(1), [member]);
    expect(first).toEqual(before[0]);
    expect(second).not.toEqual(before[1]);

    // An export that fails leaves the setting where it was.
    fake.setMode("failing");
    await world.exportNow(member.user);
    expect(await keptOf()).toEqual([second!.id]);
    fake.setMode("ok");

    // Turned off while an export is going, it stays off.
    await world.finish(await world.start(member.user), member.user, {
      ...world.client,
      createSpreadsheet: async (...args) => {
        await keep(member, false);
        return world.client.createSpreadsheet(...args);
      },
    });
    expect(world.filesOf(member)).toHaveLength(3);
    expect(await keptOf()).toEqual([]);
  });

  it("011 AC-3.2 a refresh rewrites every month in the same spreadsheet, adds the new month and updates About", async () => {
    const member = await keptHouse("Refreshed house", addMonths(T, -1));
    const file = fileOf(member);
    const { id } = file;
    const updated = tabOf(file, "About")[3]![1] as number;
    expect(tabOf(file, "About")[5]).toEqual(["Keep it up to date", "Off"]);
    await world.spend(member, addMonths(T, -1), { amount: 4200, description: "Forgotten" });

    // The first night of next month.
    const at = zonedMoment(`${addMonths(T, 1)}-01`, "03:45", ZONE);
    await runJob(at, [member]);
    expect(world.filesOf(member)).toHaveLength(1);
    expect(fileOf(member).id).toBe(id);
    expect(file.tabs.map((tab) => tab.title)).toEqual([
      "About",
      "Overview",
      ...[-1, 0, 1].map((count) => formatMonth(addMonths(T, count), "en")),
    ]);
    const past = tabOf(file, formatMonth(addMonths(T, -1), "en"));
    expect(past.flat()).toEqual(expect.arrayContaining(["Forgotten", 42]));
    const about = tabOf(file, "About");
    expect(about[3]![1]).toBeGreaterThan(updated);
    expect(about[5]).toEqual(["Keep it up to date", "On"]);
    expect(await refreshesOf(member)).toEqual([{ result: "ok", error_code: null, months: 3 }]);
    expect((await world.screenOf(member.user)).latest).toMatchObject({
      lastRefreshedAt: at,
      lastResult: "ok",
    });
  });

  it("011 AC-3.3 a refund, a correction, a deletion and a real bill in past months all show", async () => {
    const member = await keptHouse("Changing house", addMonths(T, -2));
    const past = addMonths(T, -1);
    const title = formatMonth(past, "en");
    const refunded = await world.spend(member, past, { amount: 5000, description: "Coat" });
    const corrected = await world.spend(member, past, { amount: 7000, description: "Typo" });
    const deleted = await world.spend(member, past, { amount: 9000, description: "Twice" });
    const bill = await world.as(member.user, (tx) =>
      createBill(tx, {
        name: "Water",
        amount: 11000,
        categoryId: member.categories.bills,
        frequency: "monthly",
        firstDueOn: lastDayOf(past),
        isFixed: false,
      }),
    );
    await runJob(night(1), [member]);
    const before = tabOf(fileOf(member), title);
    expect(before.flat()).toEqual(expect.arrayContaining(["Coat", "Typo", "Twice", "Estimate"]));

    await world.as(member.user, async (tx) => {
      await addRefund(tx, refunded, { amount: 2000, receivedOn: today });
      await updateExpense(tx, corrected, { amount: 7100, description: "Fixed" });
      await deleteExpense(tx, deleted);
      await confirmBillPeriod(tx, bill, past, { amount: 12300, paidOn: lastDayOf(past) });
    });
    await runJob(night(2), [member]);
    const rows = tabOf(fileOf(member), title);
    const row = (description: string) => rows.find((each) => each[1] === description);
    // Paid, refunded, final cost.
    expect(row("Coat")!.slice(3, 6)).toEqual([50, 20, 30]);
    expect(row("Fixed")!.slice(3, 6)).toEqual([71, null, 71]);
    expect(row("Typo")).toBeUndefined();
    expect(row("Twice")).toBeUndefined();
    expect(row("Water")![3]).toBe(123);
    const inHomi = await world.as(member.user, (tx) => getMonthSummary(tx, past));
    expect(rows.findLast((each) => each[0] === "Expenses")).toContain(inHomi.expenses / 100);
  });

  it("011 AC-3.4 the adult's own tab stays, a renamed Homi tab is still found, and edits in Homi's tabs are replaced", async () => {
    const member = await keptHouse("Own tabs house");
    const file = fileOf(member);
    file.title = "Our money";
    const about = file.tabs[0]!;
    const own = {
      ...structuredClone(about),
      sheetId: 777,
      title: "My sums",
      metadata: [],
      rows: [[{ userEnteredValue: { stringValue: "mine" } }]],
    };
    // A copy the adult made of a Homi tab carries Homi's marker too.
    const copy = { ...structuredClone(about), sheetId: 778, title: "Copy of About" };
    file.tabs.push(own, copy);
    about.title = "Renamed";
    about.rows = [[{ userEnteredValue: { stringValue: "typed over" } }]];
    const kept = structuredClone([own, copy]);

    await runJob(night(1), [member]);
    expect(file.title).toBe("Our money");
    expect(file.tabs.slice(-2)).toEqual(kept);
    const rewritten = file.tabs.find((tab) => tab.sheetId === about.sheetId)!;
    expect(rewritten.title).toBe("About");
    expect(valuesOf(rewritten)[0]).toEqual(["Made by Homi"]);
    expect(file.tabs).toHaveLength(5);
  });

  it("011 AC-3.5 turned off, the spreadsheet isn't touched", async () => {
    const member = await keptHouse("Turned off house");
    const before = structuredClone(fileOf(member));
    await keep(member, false);
    await world.spend(member, T, { description: "After turning off" });
    fake.calls.length = 0;
    await runJob(night(1), [member]);
    expect(fake.calls).toEqual([]);
    expect(fileOf(member)).toEqual(before);

    // Turned off while a refresh waits for Google: nothing more is written.
    await keep(member, true);
    const slow: GoogleClient = {
      ...world.client,
      accessToken: async (token) => {
        await keep(member, false);
        return world.client.accessToken(token);
      },
    };
    await runJob(night(1), [member], { client: slow });
    expect(fileOf(member)).toEqual(before);
    expect(await refreshesOf(member)).toMatchObject([{ result: "failed", error_code: "stopped" }]);
  });

  it("011 AC-3.6 two adults each have their own refreshed spreadsheet", async () => {
    const first = await keptHouse("Two adults house");
    const second = await fixtures.memberWithLogin(first.houseId, "adult", "Second adult");
    await world.connect(second);
    await world.exportNow(second.user);
    await keep(second, true);
    await world.spend(first, T, { description: "Seen by both" });
    await runJob(night(1), [first]);
    for (const member of [first, second]) {
      expect(world.filesOf(member)).toHaveLength(1);
      expect(fileOf(member).tabs.flatMap((tab) => valuesOf(tab).flat())).toContain("Seen by both");
      expect(await refreshesOf(member)).toMatchObject([{ result: "ok" }]);
    }
    expect(fileOf(first).id).not.toBe(fileOf(second).id);
  });

  it("011 AC-3.8 the job refreshes once a night after 03:00 house time, even though it runs hourly", async () => {
    const member = await keptHouse("Hourly house");
    const abroad = await keptHouse("New York house");
    await sql`
      update identity.houses set time_zone = 'America/New_York'
      where id = ${abroad.houseId}`.execute(fixtures.db);
    // From 00:45 in Jerusalem, two nights.
    for (let hour = 0; hour < 48; hour++) {
      await runJob(new Date(night(1, "00:45").getTime() + hour * 3_600_000), [member, abroad]);
    }
    const times = async (of: TestMember) =>
      (
        await sql<{ started_at: Date }>`
          select started_at from google.export_runs
          where member_id = ${of.memberId} and kind = 'refresh' order by started_at`.execute(
          fixtures.db,
        )
      ).rows.map((row) => row.started_at);
    expect(await times(member)).toEqual([night(1), night(2)]);
    const newYork = (count: number) =>
      zonedMoment(addDays(today, count), "03:45", "America/New_York");
    expect(await times(abroad)).toEqual([newYork(1), newYork(2)]);
  });

  it("two runs of the job at once refresh each spreadsheet once", async () => {
    const member = await keptHouse("Two jobs house");
    await Promise.all([runJob(night(1), [member]), runJob(night(1), [member])]);
    expect(await refreshesOf(member)).toMatchObject([{ result: "ok" }]);
  });

  it("an export that is going isn't disturbed; the refresh waits for the next hour", async () => {
    const member = await keptHouse("Busy adult house");
    const going = await world.start(member.user);
    await runJob(night(1), [member]);
    expect(await refreshesOf(member)).toEqual([]);
    // That export fails, so the kept spreadsheet is still the one to refresh.
    fake.setMode("failing");
    await world.finish(going, member.user);
    fake.setMode("ok");
    await runJob(night(1, "04:45"), [member]);
    expect(await refreshesOf(member)).toMatchObject([{ result: "ok" }]);
  });

  it("a write Google refuses leaves the old tabs whole, and the others are still refreshed", async () => {
    const refused = await keptHouse("Refused house");
    const next = await keptHouse("Next house");
    const before = structuredClone(fileOf(refused));
    await world.spend(refused, T, { description: "Not written" });
    fake.failNextWrite({ status: 400, reason: "badRequest" });
    await runJob(night(1), [refused, next]);
    expect(fileOf(refused)).toEqual(before);
    expect(await refreshesOf(refused)).toEqual([
      { result: "temporary_failure", error_code: "bad_request", months: null },
    ]);
    expect((await world.screenOf(refused.user)).latest).toMatchObject({
      keepUpToDate: true,
      lastResult: "temporary_failure",
    });
    expect(await refreshesOf(next)).toMatchObject([{ result: "ok" }]);
  });

  it("money that suddenly starts over ten years ago leaves the spreadsheet as it was, until it's corrected", async () => {
    const member = await keptHouse("Mistyped house");
    const before = structuredClone(fileOf(member));
    const typo = await world.spend(member, "0026-03");
    await runJob(night(1), [member]);
    expect(fileOf(member)).toEqual(before);
    expect(await refreshesOf(member)).toMatchObject([
      { result: "temporary_failure", error_code: "too_many_months" },
    ]);
    await world.as(member.user, (tx) => updateExpense(tx, typo, { paidOn: `${T}-01` }));
    await runJob(night(2), [member]);
    expect(await refreshesOf(member)).toMatchObject([{}, { result: "ok", error_code: null }]);
  });

  it("a house whose money was all deleted has no month left in its spreadsheet", async () => {
    const member = await keptHouse("Emptied house");
    await world.as(member.user, async (tx) => {
      const { id } = await tx
        .selectFrom("finance.expenses")
        .select("id")
        .where("deleted_at", "is", null)
        .executeTakeFirstOrThrow();
      await deleteExpense(tx, id);
    });
    await runJob(night(1), [member]);
    expect(fileOf(member).tabs.map((tab) => tab.title)).toEqual(["About", "Overview"]);
    expect(await refreshesOf(member)).toMatchObject([{ result: "ok", months: 0 }]);
  });

  it("the money is read as the adult, never as the service role", async () => {
    const member = await keptHouse("Own rights house");
    // Removed without anything else being told: the login no longer opens the house.
    await sql`
      update identity.members set removed_at = now(), removed_reason = 'removed'
      where id = ${member.memberId}`.execute(fixtures.db);
    fake.calls.length = 0;
    await runJob(night(1), [member]);
    expect(fake.calls).toEqual([]);
    expect(await refreshesOf(member)).toEqual([]);
  });

  it("a run stops starting refreshes after 200 seconds, and the next one takes the rest", async () => {
    const members = [await keptHouse("First slow house"), await keptHouse("Second slow house")];
    let now = night(1).getTime();
    const slow: GoogleClient = {
      ...world.client,
      replaceHomiTabs: async (...args) => {
        await world.client.replaceHomiTabs(...args);
        now += STOP_STARTING_MS;
      },
    };
    const done = async () => (await Promise.all(members.map(refreshesOf))).flat().length;
    await runJob(() => new Date(now), members, { client: slow });
    expect(await done()).toBe(1);
    await runJob(night(1, "04:45"), members);
    expect(await done()).toBe(2);
  });

  it("at most 20 are refreshed in a run", async () => {
    const first = await keptHouse("Many adults house");
    for (let count = 0; count < REFRESH_LIMIT; count++) {
      const adult = await fixtures.memberWithLogin(first.houseId, "adult", `Adult ${count}`);
      await world.connect(adult);
      await world.exportNow(adult.user);
      await keep(adult, true);
    }
    const done = async () =>
      (
        await sql<{ count: number }>`
          select count(*)::int as count from google.export_runs
          where house_id = ${first.houseId} and kind = 'refresh' and result = 'ok'`.execute(
          fixtures.db,
        )
      ).rows[0]!.count;
    await runJob(night(1), [first]);
    expect(await done()).toBe(20);
    await runJob(night(1, "04:45"), [first]);
    expect(await done()).toBe(21);
  });
});

describe("the google-sheets-refresh job", () => {
  const env = (homiEnv: string): Env =>
    ({
      HOMI_ENV: homiEnv,
      GOOGLE_DRIVE_CLIENT_ID: "fake-client",
      GOOGLE_DRIVE_CLIENT_SECRET: "fake-client-secret",
      GOOGLE_TOKEN_KEY: randomBytes(32).toString("base64"),
    }) as Env;
  /** Runs the job with these switches, in a transaction that's undone. */
  async function started(settings: Env, on: readonly string[]): Promise<number> {
    const refresh = vi.fn(async () => undefined);
    const undo = new Error(`undo ${randomUUID()}`);
    await fixtures.db
      .transaction()
      .execute(async (tx) => {
        await sql`
          update platform.release_switches set enabled_in_production = feature = any(${on}::text[])`.execute(
          tx,
        );
        const db = {
          transaction: () => ({
            setIsolationLevel: () => ({
              execute: (work: (inner: typeof tx) => Promise<unknown>) => work(tx),
            }),
          }),
        } as unknown as typeof fixtures.db;
        await googleSheetsRefreshJob(() => settings, refresh).ownTransactions(db);
        throw undo;
      })
      .catch((error: unknown) => {
        if (error !== undo) throw error;
      });
    return refresh.mock.calls.length;
  }

  it("011 AC-6.7 in production with export off the job does nothing", async () => {
    expect(await started(env("production"), ["finance"])).toBe(0);
    expect(await started(env("production"), ["export"])).toBe(0);
    expect(await started(env("production"), ["finance", "export"])).toBe(1);
    expect(await started(env("test"), [])).toBe(1);
  });

  it("011 AC-5.2 a deleted house's spreadsheets aren't refreshed, and are again after a restore", async () => {
    const member = await keptHouse("Deleted kept house");
    const admin = await fixtures.memberWithLogin(member.houseId, "admin", "The admin");
    const files = structuredClone(world.filesOf(member));
    await world.as(admin.user, (tx) => deleteHouse(tx, "Deleted kept house"));
    await runJob(night(1), [member]);
    expect(await refreshesOf(member)).toEqual([]);
    expect(world.filesOf(member)).toEqual(files);

    await world.as(admin.user, (tx) => restoreHouse(tx, member.houseId));
    await runJob(night(2), [member]);
    expect(await refreshesOf(member)).toMatchObject([{ result: "ok" }]);
  });

  it("does nothing without the Google settings", async () => {
    expect(await started({ HOMI_ENV: "local" } as Env, ["finance", "export"])).toBe(0);
  });

  it("google:next-night makes a refreshed spreadsheet due again", async () => {
    const member = await keptHouse("Next night house");
    await runJob(night(1), [member]);
    await runJob(night(1), [member]);
    expect(await refreshesOf(member)).toHaveLength(1);
    const pg = postgres(inject("databaseUrl"), { max: 1, onnotice: () => {} });
    try {
      // Undone at the end: it changes every kept spreadsheet on this computer.
      await expect(
        pg.begin(async (tx) => {
          expect(await letANightPass(tx)).toBeGreaterThanOrEqual(1);
          const rows = await tx`
            select s.last_refreshed_at, r.started_at from google.spreadsheets s
            join google.export_runs r on r.spreadsheet_id = s.id and r.kind = 'refresh'
            where s.member_id = ${member.memberId}`;
          expect(rows).toEqual([{ last_refreshed_at: night(0), started_at: night(0) }]);
          throw new Error("undo");
        }),
      ).rejects.toThrow("undo");
    } finally {
      await pg.end();
    }
  });
});
