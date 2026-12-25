import { randomBytes } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { addMonths, monthOf, todayIn } from "@/lib/months";
import { createExpense } from "@/modules/finance";
import { connectDrive, getExportScreen, GoogleError } from "@/modules/google";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 011, T007: what the export screen is told (getExportScreen), against
// the local database. The screen itself is in tests/e2e/export.spec.ts.

const fixtures = new Fixtures();
const KEY = randomBytes(32);
const TOKEN = `fake-refresh-${randomBytes(12).toString("hex")}`;
const settings = { documentsUrl: "https://docs.google.com/spreadsheets/d" };
type MoneyMember = TestMember & { categories: Record<string, string> };
let adult: MoneyMember;
let other: TestMember;
const T = monthOf(todayIn("Asia/Jerusalem"));

const as = <R>(user: SignedInUser, step: Parameters<typeof withUserTransaction<R>>[1]) =>
  withUserTransaction(user, step, fixtures.db);
const screenOf = (user: SignedInUser) => as(user, (tx) => getExportScreen(tx, settings));
const spend = (member: MoneyMember, month: string) =>
  as(member.user, (tx) =>
    createExpense(tx, {
      amount: 1000,
      categoryId: member.categories.car!,
      paidOn: `${month}-01`,
    }),
  );

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.moneyHouse("Screen house");
  other = await fixtures.memberWithLogin(adult.houseId, "adult", "Other adult");
});
afterAll(() => fixtures.cleanUp());

describe("what the export screen is told (spec 011)", () => {
  it("011 AC-1.5 a house without money has nothing to export", async () => {
    expect(await screenOf(adult.user)).toEqual({
      connected: null,
      accessLost: false,
      latest: null,
      running: false,
      updating: false,
      lastExport: null,
      money: { kind: "nothing" },
    });
    await spend(adult, T);
    expect((await screenOf(adult.user)).money).toEqual({ kind: "ok" });
  });

  it("011 AC-1.2 the connected account shows to its adult, never to the other adult, and no token does", async () => {
    await as(adult.user, (tx) =>
      connectDrive(tx, { email: "own.drive@example.com", refreshToken: TOKEN }, KEY),
    );
    const mine = await screenOf(adult.user);
    expect(mine.connected).toEqual({ email: "own.drive@example.com" });
    expect(JSON.stringify(mine)).not.toContain(TOKEN);
    const theirs = await screenOf(other.user);
    expect(theirs.connected).toBeNull();
    expect(JSON.stringify(theirs)).not.toContain("own.drive");
  });

  it("011 AC-4.2 access that was lost is told apart from never having connected", async () => {
    await as(other.user, (tx) =>
      connectDrive(tx, { email: "other.drive@example.com", refreshToken: TOKEN }, KEY),
    );
    await sql`
      update google.drive_connections set ended_at = now(), ended_reason = 'access_lost'
      where member_id = ${other.memberId}`.execute(fixtures.db);
    expect(await screenOf(other.user)).toMatchObject({ connected: null, accessLost: true });
    await as(other.user, (tx) =>
      connectDrive(tx, { email: "other.drive@example.com", refreshToken: TOKEN }, KEY),
    );
    expect(await screenOf(other.user)).toMatchObject({
      connected: { email: "other.drive@example.com" },
      accessLost: false,
    });
  });

  it("money that starts over ten years ago names its first month", async () => {
    const old = await fixtures.moneyHouse("Old money house");
    await spend(old, T);
    await spend(old, addMonths(T, -119));
    expect((await screenOf(old.user)).money).toEqual({ kind: "ok" });
    await spend(old, addMonths(T, -120));
    expect((await screenOf(old.user)).money).toEqual({
      kind: "too_long",
      firstMonth: addMonths(T, -120),
    });
  });

  it("011 AC-6.1 a newcomer and a removed member are refused", async () => {
    const removed = await fixtures.removedMemberWithLogin(adult.houseId, "Screen removed");
    for (const user of [removed.user, await fixtures.loginWithoutHouse()]) {
      await expect(screenOf(user)).rejects.toEqual(new GoogleError("not_allowed"));
    }
  });
});
