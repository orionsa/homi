import { randomBytes } from "node:crypto";

import { sql } from "kysely";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import type { Database } from "@/lib/db/client";
import { withUserSnapshot, type SignedInUser } from "@/lib/db/transaction";
import { formatMonth } from "@/lib/format";
import { addMonths, monthOf, monthsBetween, todayIn, type Month } from "@/lib/months";
import { getFirstMonth, getMonthSummary, listCategories } from "@/modules/finance";
import {
  getExportScreen,
  GoogleCallError,
  GoogleError,
  runExport,
  type GoogleClient,
} from "@/modules/google";

import { seedBudgets } from "../../scripts/seed-budgets.ts";
import { seedMoney } from "../../scripts/seed-money.ts";
import messages from "../../messages/en.json";
import type { FakeGoogle } from "../fakes/google-server";
import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { startGoogleWorld, valuesOf, type GoogleWorld, type MoneyMember } from "./google-world";

/**
 * "Export now" (spec 011, T008): the real commands and the real client, with
 * the local database and the fake Google. The cells are read as Google
 * received them.
 */

const fixtures = new Fixtures();
const pg = postgres(inject("databaseUrl"), { max: 1, onnotice: () => {} });
const today = todayIn("Asia/Jerusalem");
const T = monthOf(today);

let fake: FakeGoogle;
let client: GoogleClient;
let KEY: Buffer;
let world: GoogleWorld;
let seeded: MoneyMember;
let printed: string[];

const as: GoogleWorld["as"] = (user, step) => world.as(user, step);
const screenOf = (user: SignedInUser) => world.screenOf(user);
const start = (user: SignedInUser) => world.start(user);
const finish = (runId: string, user: SignedInUser, by = client) => world.finish(runId, user, by);
const exportNow = (user: SignedInUser) => world.exportNow(user);
const connect = (member: TestMember, name?: string) => world.connect(member, name);
const houseWithMoney = (name: string) => world.houseWithMoney(name, T);
const spend = (member: MoneyMember, month: Month, description?: string) =>
  world.spend(member, month, { description });
const runsOf = (member: TestMember) => world.runsOf(member);
const filesOf = (member: TestMember) => world.filesOf(member);

/**
 * The test database, noting each transaction's isolation level, and losing
 * its answer to the ones numbered in `lost` (from 1) after they committed.
 */
function losingAnswers(lost: number[]) {
  const levels: string[] = [];
  const db = {
    transaction: () => ({
      setIsolationLevel: (level: "read committed" | "repeatable read") => ({
        execute: async (work: Parameters<ReturnType<Database["transaction"]>["execute"]>[0]) => {
          levels.push(level);
          const number = levels.length;
          const result = await fixtures.db.transaction().setIsolationLevel(level).execute(work);
          if (lost.includes(number)) throw new Error("connection lost");
          return result;
        },
      }),
    }),
  } as unknown as Database;
  return { db, levels };
}

const agorot = (shekels: unknown) => Math.round(Number(shekels) * 100);

beforeAll(async () => {
  requireSupabaseApi();
  world = await startGoogleWorld(fixtures);
  ({ fake, client, key: KEY } = world);
  seeded = await fixtures.moneyHouse("Seeded export house");
  const adult = await fixtures.memberWithLogin(seeded.houseId, "adult", "Second adult");
  const kidId = await fixtures.kidIn(seeded.houseId, "Export kid");
  const members = { adminId: seeded.memberId, adultId: adult.memberId };
  await pg.begin((tx) => seedMoney(tx, seeded.houseId, { ...members, kidId }, today));
  await pg.begin((tx) => seedBudgets(tx, seeded.houseId, members, today));
  await sql`update identity.members set language = 'en' where id = ${seeded.memberId}`.execute(
    fixtures.db,
  );
  await connect(seeded);
  await exportNow(seeded.user);
});
afterAll(async () => {
  await fake.close();
  await fixtures.cleanUp();
  await pg.end();
});
beforeEach(() => {
  fake.setMode("ok");
  printed = [];
  for (const level of ["info", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void printed.push(args.join(" ")));
  }
});

describe("what an export makes (spec 011, User Story 2)", () => {
  const file = () => filesOf(seeded)[0]!;

  it("011 AC-1.4 an export has a tab for every month from the first to the current, in order", async () => {
    const first = (await as(seeded.user, getFirstMonth))!;
    const months = Array.from({ length: monthsBetween(first, T) + 1 }, (_, i) =>
      addMonths(first, i),
    );
    expect(months.length).toBeGreaterThan(12);
    expect(file().title).toBe("Homi – Seeded export house – money");
    expect(file().tabs.map((tab) => tab.title)).toEqual([
      "About",
      "Overview",
      ...months.map((month) => formatMonth(month, "en")),
    ]);
    expect((await runsOf(seeded))[0]).toMatchObject({ result: "ok", months: months.length });
    expect((await screenOf(seeded.user)).latest).toMatchObject({
      url: `${fake.url}/spreadsheets/${file().id}`,
      keepUpToDate: false,
      lastResult: "ok",
      lastRefreshedAt: expect.any(Date),
    });
  });

  it("011 AC-2.2 every exported total equals Homi's to the agora, for every seeded month", async () => {
    const first = (await as(seeded.user, getFirstMonth))!;
    const categories = await as(seeded.user, (tx) => listCategories(tx));
    const nameOf = (id: string) => {
      const category = categories.find((each) => each.id === id)!;
      return category.name ?? messages.financeCategories[category.defaultKey!];
    };
    const overview = valuesOf(file().tabs[1]!);
    for (const [index, tab] of file().tabs.slice(2).entries()) {
      const month = addMonths(first, index);
      const inHomi = await as(seeded.user, (tx) => getMonthSummary(tx, month));
      const rows = valuesOf(tab);
      // The month's totals are the last part: after the last empty row.
      const totals = new Map(
        rows
          .slice(rows.findLastIndex((row) => row.every((cell) => cell === null)) + 1)
          .map((row) => [row[0], agorot(row.find((cell) => typeof cell === "number"))]),
      );
      expect(totals.get("Income"), month).toBe(inHomi.income);
      expect(totals.get("Expenses"), month).toBe(inHomi.expenses);
      expect(totals.get("Left"), month).toBe(inHomi.left);
      expect(totals.get("Must"), month).toBe(inHomi.must);
      expect(totals.get("Nice-to-have"), month).toBe(inHomi.niceToHave);
      for (const { categoryId, total } of inHomi.categories) {
        const row = rows.find((each) => each[0] === `Total ${nameOf(categoryId)}`);
        expect(
          agorot(row?.find((cell) => typeof cell === "number")),
          `${month} ${nameOf(categoryId)}`,
        ).toBe(total);
      }
      expect(overview[index + 1]!.slice(0, 4), month).toEqual([
        tab.title,
        inHomi.income / 100,
        inHomi.expenses / 100,
        inHomi.left / 100,
      ]);
    }
  });

  it("011 AC-2.1 a month has its expenses by category, then its income, then its totals", async () => {
    const rows = valuesOf(file().tabs.at(-2)!);
    const at = (text: string) => rows.findIndex((row) => row[0] === text);
    expect(rows[0]!.slice(0, 3)).toEqual(["Date", "Description", "Must or nice-to-have"]);
    const categoryTotal = rows.findLastIndex((row) => String(row[0]).startsWith("Total "));
    expect(at("Total income")).toBe(categoryTotal);
    expect(at("Left")).toBeGreaterThan(at("Total income"));
  });

  it("011 AC-2.8 the spreadsheet is in the adult's language, and Hebrew runs right to left", async () => {
    expect(file().tabs.every((tab) => !tab.rightToLeft)).toBe(true);
    // A new member's language is Hebrew.
    const hebrew = await houseWithMoney("בית בעברית");
    await exportNow(hebrew.user);
    const theirs = filesOf(hebrew)[0]!;
    expect(theirs.title).toBe("הומי – בית בעברית – כספים");
    expect(theirs.tabs.map((tab) => tab.title)).toEqual(["אודות", "סקירה", formatMonth(T, "he")]);
    expect(theirs.tabs.every((tab) => tab.rightToLeft)).toBe(true);
    const formats = theirs.tabs[2]!.rows.flat().map((cell) => cell.userEnteredFormat?.numberFormat);
    expect(formats.map((each) => each?.type)).toEqual(expect.arrayContaining(["DATE", "CURRENCY"]));
  });

  it("011 AC-2.9 About says who made it, for which house and when; Overview has a row per month", async () => {
    const about = valuesOf(file().tabs[0]!);
    expect(about[0]).toEqual(["Made by Homi"]);
    expect(about[1]).toEqual(["House", "Seeded export house"]);
    expect(about[2]).toEqual(["Made by", "Seeded export house adult"]);
    expect(about[3]).toEqual(["Last updated", expect.any(Number)]);
    expect(about[4]![0]).toMatch(/Homi replaces its own tabs/);
    // A heading and a total around the months.
    expect(file().tabs[1]!.rows).toHaveLength(file().tabs.length - 2 + 2);
  });
});

describe("how an export runs (spec 011, User Story 1)", () => {
  it("011 AC-1.6 a second export makes a new spreadsheet and leaves the first", async () => {
    const member = await houseWithMoney("Twice house");
    await exportNow(member.user);
    const [first] = filesOf(member);
    const before = structuredClone(first);
    await spend(member, T, "After the first");
    await exportNow(member.user);
    const [, second] = filesOf(member);
    expect(filesOf(member)).toHaveLength(2);
    expect(first).toEqual(before);
    expect((await screenOf(member.user)).latest).toMatchObject({
      url: `${fake.url}/spreadsheets/${second!.id}`,
      keepUpToDate: false,
    });
  });

  it("011 AC-1.7 an export that finishes while the screen is being read is never missed", async () => {
    // It ends right after the screen's first read, its second, and so on.
    for (let after = 1; after <= 6; after++) {
      const member = await houseWithMoney(`Finishing house ${after}`);
      const run = await start(member.user);
      let reads = 0;
      const screen = await as(member.user, (tx) =>
        getExportScreen(
          tx.withPlugin({
            transformQuery: ({ node }) => node,
            transformResult: async ({ result }) => {
              if (++reads === after) await finish(run, member.user);
              return result;
            },
          }),
          world.settings,
        ),
      );
      expect(reads, `after read ${after}`).toBeGreaterThanOrEqual(after);
      // Still going, so the screen looks again; or done, with its spreadsheet.
      expect(screen.running || screen.latest !== null, `after read ${after}`).toBe(true);
    }
  });

  it("011 AC-1.7 a finished run is there when the adult comes back", async () => {
    const member = await houseWithMoney("Come back house");
    const run = await start(member.user);
    expect(await screenOf(member.user)).toMatchObject({ running: true, lastExport: null });
    await finish(run, member.user);
    expect(await screenOf(member.user)).toMatchObject({
      running: false,
      lastExport: "ok",
      latest: { url: expect.stringContaining("/spreadsheets/") },
    });
  });

  it("011 AC-1.8 a failed export leaves no spreadsheet outside the trash", async () => {
    const member = await houseWithMoney("Failing house");
    // Google doesn't answer properly: nothing is made.
    fake.setMode("failing");
    await exportNow(member.user);
    fake.setMode("ok");
    expect(filesOf(member)).toHaveLength(0);
    expect(await screenOf(member.user)).toMatchObject({
      connected: { email: expect.any(String) },
      latest: null,
      lastExport: "failed",
    });

    // Google made it, but the account was disconnected meanwhile.
    const run = await start(member.user);
    await finish(run, member.user, {
      ...client,
      createSpreadsheet: async (...args) => {
        const made = await client.createSpreadsheet(...args);
        await sql`
          update google.drive_connections set ended_at = now(), ended_reason = 'disconnected'
          where member_id = ${member.memberId}`.execute(fixtures.db);
        return made;
      },
    });
    expect(filesOf(member).map((file) => file.trashed)).toEqual([true]);
    expect(await runsOf(member)).toEqual([
      { result: "failed", error_code: "backend_error", months: null },
      { result: "failed", error_code: "not_connected", months: null },
    ]);

    // And after connecting again, trying again works.
    await connect(member);
    await exportNow(member.user);
    expect(await screenOf(member.user)).toMatchObject({ lastExport: "ok" });
  });

  it("011 AC-2.2 a month's rows and totals are read at one moment", async () => {
    const member = await houseWithMoney("One moment house");
    const { db, levels } = losingAnswers([]);
    await runExport(db, await start(member.user), member.user, client, KEY);
    // The reading, the last look before Google is asked for a spreadsheet, and the saving.
    expect(levels).toEqual(["repeatable read", "read committed", "read committed"]);

    // And in such a transaction, what others save meanwhile isn't seen.
    await withUserSnapshot(
      member.user,
      async (tx) => {
        const before = await getMonthSummary(tx, T);
        await spend(member, T, "Meanwhile");
        expect(await getMonthSummary(tx, T)).toEqual(before);
      },
      fixtures.db,
    );
  });

  it("an export that was saved is never trashed, even when the database's answers get lost", async () => {
    const member = await houseWithMoney("Lost answer house");
    // The answer to the saving, and to the first look at what became of it.
    const { db } = losingAnswers([3, 4]);
    await runExport(db, await start(member.user), member.user, client, KEY);
    expect(filesOf(member).map((file) => file.trashed)).toEqual([false]);
    expect(await runsOf(member)).toMatchObject([{ result: "ok" }]);
    expect(await screenOf(member.user)).toMatchObject({ lastExport: "ok" });
  });

  it("connecting another account during an export keeps the new one, and trashes the old one's file", async () => {
    const member = await houseWithMoney("Switching house");
    await finish(await start(member.user), member.user, {
      ...client,
      createSpreadsheet: async (...args) => {
        const made = await client.createSpreadsheet(...args);
        await connect(member, "second");
        return made;
      },
    });
    expect(filesOf(member).map((file) => file.trashed)).toEqual([true]);
    const second = { connected: { email: `second-${member.memberId}@example.com` } };
    expect(await screenOf(member.user)).toMatchObject({ ...second, latest: null });

    // Losing access to the account the export began with doesn't end the new one.
    await finish(await start(member.user), member.user, {
      ...client,
      createSpreadsheet: async () => {
        await connect(member, "third");
        throw new GoogleCallError("access_lost", "auth_error");
      },
    });
    expect(await screenOf(member.user)).toMatchObject({
      connected: { email: `third-${member.memberId}@example.com` },
      accessLost: false,
    });
  });

  it("access taken away in Google ends the connection and empties its token", async () => {
    const member = await houseWithMoney("Withdrawn house");
    fake.withdraw(`drive-${member.memberId}@example.com`);
    await exportNow(member.user);
    expect(await runsOf(member)).toEqual([
      { result: "access_lost", error_code: "invalid_grant", months: null },
    ]);
    expect(await screenOf(member.user)).toMatchObject({ connected: null, accessLost: true });
    const { rows } = await sql<{ secret: Buffer | null }>`
      select t.secret from google.drive_tokens t
      join google.drive_connections c on c.id = t.connection_id
      where c.member_id = ${member.memberId}`.execute(fixtures.db);
    expect(rows).toEqual([{ secret: null }]);
  });

  it("a token this server can't open asks for connecting again", async () => {
    const member = await houseWithMoney("Changed key house");
    await runExport(fixtures.db, await start(member.user), member.user, client, randomBytes(32));
    expect(await runsOf(member)).toMatchObject([{ error_code: "token_unreadable" }]);
    expect(await screenOf(member.user)).toMatchObject({ connected: null, accessLost: true });
  });

  it("two starts at once: one runs, the other is told one is going", async () => {
    const member = await houseWithMoney("Two starts house");
    const results = await Promise.allSettled([start(member.user), start(member.user)]);
    expect(results.map((each) => each.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(results.find((each) => each.status === "rejected")).toMatchObject({
      reason: new GoogleError("already_running"),
    });
  });

  it("a run cut off over ten minutes ago counts as failed and doesn't block the next", async () => {
    const member = await houseWithMoney("Cut off house");
    const old = await start(member.user);
    await sql`
      update google.export_runs set started_at = now() - interval '11 minutes'
      where id = ${old}`.execute(fixtures.db);
    // The connection is older than the run, as it would be. Triggers off for
    // this change only: they protect created_at.
    await fixtures.db.transaction().execute(async (tx) => {
      await sql`set local session_replication_role = replica`.execute(tx);
      await sql`
        update google.drive_connections set created_at = now() - interval '1 hour'
        where member_id = ${member.memberId}`.execute(tx);
    });
    expect(await screenOf(member.user)).toMatchObject({ running: false, lastExport: "failed" });
    await exportNow(member.user);
    // The old one finishing after all makes nothing.
    await finish(old, member.user);
    expect(filesOf(member)).toHaveLength(1);
    expect(await runsOf(member)).toMatchObject([
      { result: "failed", error_code: "cut_off" },
      { result: "ok" },
    ]);
  });

  it("an adult removed during a run exports nothing", async () => {
    const admin = await houseWithMoney("Removal house");
    const member = await fixtures.memberWithLogin(admin.houseId, "adult", "Leaving adult");
    await connect(member);
    const remove = () =>
      sql`update identity.members set removed_at = now(), removed_reason = 'removed'
          where id = ${member.memberId}`.execute(fixtures.db);
    const restore = () =>
      sql`update identity.members set removed_at = null, removed_reason = null
          where id = ${member.memberId}`.execute(fixtures.db);

    // Before the money is read: Google is never called.
    const early = await start(member.user);
    await remove();
    fake.calls.length = 0;
    await finish(early, member.user);
    expect(fake.calls).toEqual([]);

    // While Google is making it: it ends in the trash, and nothing is recorded.
    await restore();
    await finish(early, member.user, {
      ...client,
      createSpreadsheet: async (...args) => {
        const made = await client.createSpreadsheet(...args);
        await remove();
        return made;
      },
    });
    expect(filesOf(member).map((file) => file.trashed)).toEqual([true]);
    const { rows } = await sql`
      select 1 from google.spreadsheets where member_id = ${member.memberId}`.execute(fixtures.db);
    expect(rows).toEqual([]);
  });

  it("refuses without a connection, without money, and with money over ten years old", async () => {
    const member = await fixtures.moneyHouse("Refusals house");
    const refusal = (code: GoogleError["code"]) =>
      expect(start(member.user)).rejects.toEqual(new GoogleError(code));
    await refusal("not_connected");
    await connect(member);
    await refusal("nothing_to_export");
    await spend(member, "0026-03");
    await refusal("too_many_months");
    expect(await runsOf(member)).toEqual([]);
  });

  it("011 SC-002 36 months go in one write, within a minute", async () => {
    const member = await fixtures.moneyHouse("Three years house");
    await connect(member);
    for (let back = 0; back < 36; back++) await spend(member, addMonths(T, -back));
    fake.calls.length = 0;
    const began = Date.now();
    await exportNow(member.user);
    expect(Date.now() - began).toBeLessThan(60_000);
    expect(fake.calls).toEqual(["POST /token", "POST /v4/spreadsheets"]);
    expect(filesOf(member)[0]!.tabs).toHaveLength(38);
  });

  it("a failure's log line names no account, token or Google text", async () => {
    const member = await houseWithMoney("Quiet house");
    fake.setMode("busy");
    await exportNow(member.user);
    expect(printed.join("\n")).toContain("rate_limit_exceeded");
    for (const secret of ["drive-", "fake-refresh", "fake-access", "fake-google-message-text"]) {
      expect(printed.join("\n")).not.toContain(secret);
    }
  });
});
