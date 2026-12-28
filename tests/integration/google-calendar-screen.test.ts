import { randomBytes } from "node:crypto";

import { sql } from "kysely";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import { connectCalendar, connectDrive, getCalendarScreen, GoogleError } from "@/modules/google";

import { readTokens } from "../../scripts/check-google-calendar";
import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

/** What the Google Calendar screen is given (spec 013, T006), on the local database. */

const KEY = randomBytes(32);
const EMAIL = "dana.screen@example.com";
const TOKEN = "made-up-calendar-token";
const fixtures = new Fixtures();
let dana: TestMember;
let housemate: TestMember;

const screenOf = (member: Pick<TestMember, "user">) =>
  withUserTransaction(member.user, getCalendarScreen, fixtures.db);
const connect = (member: TestMember, email: string, refreshToken = TOKEN) =>
  withUserTransaction(
    member.user,
    (tx) => connectCalendar(tx, { email, refreshToken }, KEY),
    fixtures.db,
  );

beforeAll(async () => {
  requireSupabaseApi();
  dana = await fixtures.houseWithMember("Calendar screen house");
  housemate = await fixtures.memberWithLogin(dana.houseId, "admin", "Housemate");
});
afterAll(() => fixtures.cleanUp());

describe("the Google Calendar screen", () => {
  it("013 AC-1.2 shows the adult's own account, and never a token", async () => {
    expect(await screenOf(dana)).toEqual({ connected: null, stopped: null, removal: null });
    await connect(dana, EMAIL);
    const screen = await screenOf(dana);
    expect(screen).toEqual({
      connected: { email: EMAIL, progress: { state: "first" } },
      stopped: null,
      removal: null,
    });
    expect(JSON.stringify(screen)).not.toContain(TOKEN);
  });

  it("013 AC-6.6 another adult of the house, an admin too, never sees the first one's account", async () => {
    expect(await screenOf(housemate)).toEqual({ connected: null, stopped: null, removal: null });
    await connect(housemate, "housemate@example.com");
    expect(await screenOf(housemate)).toMatchObject({
      connected: { email: "housemate@example.com" },
    });
    expect(await screenOf(dana)).toMatchObject({ connected: { email: EMAIL } });
  });

  it("shows only the connection that's still active", async () => {
    await connect(dana, "second@example.com");
    expect(await screenOf(dana)).toMatchObject({ connected: { email: "second@example.com" } });
    await withUserTransaction(
      dana.user,
      (tx) => sql`select google.disconnect_calendar()`.execute(tx),
      fixtures.db,
    );
    expect(await screenOf(dana)).toEqual({ connected: null, stopped: null, removal: null });
  });

  it("013 AC-1.6 says how the last update went, and since when Google can't be reached", async () => {
    const member = await fixtures.houseWithMember("Calendar progress house");
    await connect(member, EMAIL);
    const set = (synced: Date | null, failing: Date | null) =>
      sql`update google.calendar_connections set last_synced_at = ${synced}, failing_since = ${failing}
        where member_id = ${member.memberId}`.execute(fixtures.db);
    const progress = async () => (await screenOf(member)).connected!.progress;
    const at = new Date("2027-01-05T10:00:00Z");
    const since = new Date("2027-01-05T11:30:00Z");
    await set(at, null);
    expect(await progress()).toEqual({ state: "worked", at });
    await set(at, since);
    expect(await progress()).toEqual({ state: "failing", since, workedAt: at });
    await set(null, since);
    expect(await progress()).toEqual({ state: "failing", since, workedAt: null });
  });

  it("refuses a removed member and someone without a house", async () => {
    const removed = await fixtures.removedMemberWithLogin(dana.houseId, "Former");
    const nobody = await fixtures.loginWithoutHouse();
    for (const user of [removed.user, nobody]) {
      await expect(screenOf({ user })).rejects.toEqual(new GoogleError("not_allowed"));
    }
  });
});

describe("google:check-calendar", () => {
  it("reads both accesses of an adult who connected both, with this computer's key only", async () => {
    const database = postgres(inject("databaseUrl"), { max: 1, onnotice: () => {} });
    try {
      const both = await fixtures.houseWithMember("Calendar check house");
      await connect(both, EMAIL, "made-up-calendar");
      // Only the calendar is connected: this adult isn't the one.
      expect(await readTokens(database, KEY)).not.toMatchObject({ calendar: "made-up-calendar" });
      await withUserTransaction(
        both.user,
        (tx) => connectDrive(tx, { email: EMAIL, refreshToken: "made-up-drive" }, KEY),
        fixtures.db,
      );
      expect(await readTokens(database, KEY)).toEqual({
        calendar: "made-up-calendar",
        drive: "made-up-drive",
      });
      expect(await readTokens(database, randomBytes(32))).toMatch(/doesn't open/);
    } finally {
      await database.end();
    }
  });
});
