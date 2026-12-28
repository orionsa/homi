import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import {
  connectDrive,
  disconnectCalendar,
  disconnectDrive,
  getCalendarScreen,
  getExportScreen,
} from "@/modules/google";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { startCalendarWorld, type CalendarWorld } from "./google-calendar-world";

/**
 * Stopping (spec 013, T011, User Story 6; research R9): the "Homi" calendar
 * leaves the adult's Google account and Homi forgets its access, at once or as
 * soon as Google answers, and never later than 24 hours.
 */

const fixtures = new Fixtures();
let world: CalendarWorld;
let dana: TestMember;
let appointment: string;

beforeAll(async () => {
  requireSupabaseApi();
  world = await startCalendarWorld(fixtures);
});
afterAll(async () => {
  await world.fake.close();
  await fixtures.cleanUp();
});
beforeEach(async () => {
  world.fake.reset();
  for (const level of ["warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
  dana = await world.connectedAdult("Calendar removal");
  appointment = await world.appointment(dana);
  await world.sync(dana);
  expect(world.titlesOf(dana)).toEqual(["Dentist"]);
});

const disconnect = () => world.as(dana, disconnectCalendar);
const removalOnScreen = async () => (await world.as(dana, getCalendarScreen)).removal;
const hours = (count: number) => () => new Date(Date.now() + count * 3_600_000);
const FORGOTTEN = { has_token: false, claimed_until: null };

describe("disconnecting", () => {
  it("013 AC-6.1 disconnecting removes the Homi calendar, stops syncing and forgets the access", async () => {
    await disconnect();
    expect(await world.connectionOf(dana)).toMatchObject({
      ended_reason: "disconnected",
      removal: "pending",
      has_token: true,
    });
    expect(await removalOnScreen()).toBe("going");
    // Syncing has stopped already.
    await world.change(dana, appointment, { title: "Doctor" });
    await world.sync(dana);
    expect(world.titlesOf(dana)).toEqual(["Dentist"]);

    await world.remove(dana);
    expect(world.calendarsOf(dana)).toEqual([]);
    expect(await world.connectionOf(dana)).toMatchObject({ removal: "done", ...FORGOTTEN });
    expect(await world.as(dana, getCalendarScreen)).toEqual({
      connected: null,
      stopped: null,
      removal: null,
    });
    // Research R2: that would end Google Sheets and the nightly backup too.
    expect(world.fake.calls.filter((call) => /revoke/i.test(call))).toEqual([]);

    // Connecting again: one new calendar, filled.
    await world.connect(dana);
    await world.sync(dana);
    expect(world.calendarsOf(dana)).toHaveLength(1);
    expect(world.titlesOf(dana)).toEqual(["Doctor"]);
  });

  it("does nothing without a connection, and forgets one that never made a calendar", async () => {
    await disconnect();
    await world.remove(dana);
    await disconnect();
    expect(await world.connectionsOf(dana)).toHaveLength(1);

    await world.connect(dana);
    await disconnect();
    expect(await world.connectionOf(dana)).toMatchObject({ removal: null, ...FORGOTTEN });
    expect(await removalOnScreen()).toBeNull();
  });

  it("a calendar that's already gone counts as removed", async () => {
    world.fake.deleteCalendar(world.calendarsOf(dana)[0]!.id);
    await disconnect();
    await world.remove(dana);
    expect(await world.connectionOf(dana)).toMatchObject({ removal: "done", ...FORGOTTEN });
  });

  it("connecting with another Google account removes the first one's calendar", async () => {
    await world.connect(dana, "second");
    await world.remove(dana);
    await world.sync(dana);
    expect(world.calendarsOf(dana)).toEqual([]);
    expect(world.entriesOf(dana, "second").map((entry) => entry.summary)).toEqual(["Dentist"]);
    const [now, first] = await world.connectionsOf(dana);
    expect(first).toMatchObject({ ended_reason: "replaced", removal: "done", ...FORGOTTEN });
    expect(now).toMatchObject({ ended_reason: null, has_token: true });
  });

  it("013 AC-6.5 disconnecting the calendar leaves Google Sheets working, and the other way round", async () => {
    const grant = { email: "sheets@example.com", refreshToken: "a-drive-token" };
    await world.as(dana, (tx) => connectDrive(tx, grant, world.key));
    const sheets = () =>
      world.as(dana, (tx) => getExportScreen(tx, { documentsUrl: "https://docs.example" }));
    const before = await sheets();
    await disconnect();
    await world.remove(dana);
    expect(await sheets()).toEqual(before);

    await world.connect(dana);
    await withUserTransaction(dana.user, disconnectDrive, fixtures.db);
    await world.sync(dana);
    expect(world.titlesOf(dana)).toEqual(["Dentist"]);
    expect(world.fake.calls.filter((call) => /revoke/i.test(call))).toEqual([]);
  });
});

describe("while Google is away", () => {
  it("013 AC-6.3 disconnecting isn't held up, the removal is retried, and after 24 hours the access is forgotten", async () => {
    world.fake.setAccountMode(world.accountOf(dana), "failing");
    await disconnect();
    for (const count of [0, 5, 23.9]) await world.remove(dana, { clock: hours(count) });
    expect(await world.connectionOf(dana)).toMatchObject({
      removal: "pending",
      has_token: true,
      claimed_until: null,
      last_error: "backend_error",
    });
    expect(await removalOnScreen()).toBe("retrying");

    await world.remove(dana, { clock: hours(24.1) });
    expect(await world.connectionOf(dana)).toMatchObject({ removal: "gave_up", ...FORGOTTEN });
    expect(await removalOnScreen()).toBe("gave_up");
    world.fake.calls.length = 0;
    await world.remove(dana, { clock: hours(25) });
    expect(world.fake.calls).toEqual([]);
  });

  it("013 AC-6.3 it's removed as soon as Google is back", async () => {
    world.fake.setAccountMode(world.accountOf(dana), "failing");
    await disconnect();
    await world.remove(dana);
    expect(world.calendarsOf(dana)).toHaveLength(1);
    world.fake.setAccountMode(world.accountOf(dana), "ok");
    await world.remove(dana, { clock: hours(20) });
    expect(world.calendarsOf(dana)).toEqual([]);
    expect(await world.connectionOf(dana)).toMatchObject({ removal: "done", ...FORGOTTEN });
  });

  it("013 AC-6.3 without the Google settings the access is forgotten after 24 hours all the same", async () => {
    await disconnect();
    await world.remove(dana, { google: null, clock: hours(23) });
    expect(await world.connectionOf(dana)).toMatchObject({ removal: "pending", has_token: true });
    await world.remove(dana, { google: null, clock: hours(24.1) });
    expect(await world.connectionOf(dana)).toMatchObject({ removal: "gave_up", ...FORGOTTEN });
  });

  it("013 AC-6.3 it gives up at once when Homi's access is gone too", async () => {
    world.fake.withdraw(world.accountOf(dana));
    await disconnect();
    await world.remove(dana);
    expect(await world.connectionOf(dana)).toMatchObject({ removal: "gave_up", ...FORGOTTEN });
  });
});

describe("disconnecting while a sync is going", () => {
  /** The client, which lets the adult disconnect in the middle of one of its calls. */
  const during = (call: "createCalendar" | "replaceEntry") => ({
    ...world.client,
    [call]: async (...args: never[]) => {
      const answer = await (world.client[call] as (...all: never[]) => Promise<unknown>)(...args);
      await disconnect();
      // Whoever comes to remove it now finds it taken, and leaves it to the sync.
      await world.remove(dana);
      expect(await world.connectionOf(dana)).toMatchObject({ removal: "pending", has_token: true });
      return answer;
    },
  });

  it("013 AC-6.1 a sync under way writes nothing more, and the calendar goes", async () => {
    await world.appointment(dana, { title: "Second" });
    await world.change(dana, appointment, { title: "Doctor" });
    world.fake.calls.length = 0;
    await world.sync(dana, { client: during("replaceEntry") });
    const writes = world.fake.calls.filter((call) => /^(POST|PUT|DELETE) .*calendar/.test(call));
    expect(writes.map((call) => call.split(" ")[0])).toEqual(["PUT", "DELETE"]);
    expect(world.calendarsOf(dana)).toEqual([]);
    expect(await world.connectionOf(dana)).toMatchObject({ removal: "done", ...FORGOTTEN });
  });

  it("013 AC-6.1 a calendar that was being made is removed too", async () => {
    await disconnect();
    await world.remove(dana);
    await world.connect(dana);
    await world.sync(dana, { client: during("createCalendar") });
    expect(world.calendarsOf(dana)).toEqual([]);
    expect(await world.connectionOf(dana)).toMatchObject({ removal: "done", ...FORGOTTEN });
  });

  it("a removal that was cut off is finished by a later run", async () => {
    await disconnect();
    const claim = (until: string) =>
      sql`update google.calendar_connections
        set claimed_until = now() + ${until}::interval
        where member_id = ${dana.memberId}`.execute(fixtures.db);
    await claim("4 minutes");
    await world.remove(dana);
    expect(world.calendarsOf(dana)).toHaveLength(1);
    await claim("-1 second");
    await world.remove(dana);
    expect(world.calendarsOf(dana)).toEqual([]);
  });
});

describe("a removal that can't be recorded", () => {
  it("doesn't stop the others", async () => {
    const other = await world.connectedAdult("Calendar removal beside");
    await world.appointment(other);
    await world.sync(other);
    await disconnect();
    await world.as(other, disconnectCalendar);
    const { id } = await world.connectionOf(dana);
    // Every write to Dana's connection fails, as a fault in the database would.
    await sql`create function google.test_refuse() returns trigger language plpgsql as
      'begin raise exception ''made to fail''; end'`.execute(fixtures.db);
    await sql`create trigger test_refuse before update on google.calendar_connections
      for each row when (old.id = ${sql.lit(id)}) execute function google.test_refuse()`.execute(
      fixtures.db,
    );
    try {
      const houses = [dana.houseId, other.houseId];
      await world.remove(dana, { houses, clock: hours(24.1) });
    } finally {
      await sql`drop trigger test_refuse on google.calendar_connections`.execute(fixtures.db);
      await sql`drop function google.test_refuse()`.execute(fixtures.db);
    }
    expect(await world.connectionOf(dana)).toMatchObject({ removal: "pending" });
    expect(await world.connectionOf(other)).toMatchObject({ removal: "gave_up", ...FORGOTTEN });
  });
});
