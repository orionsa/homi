import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Transaction } from "@/lib/db/transaction";
import { getCalendarScreen, releaseHouse, releaseMember } from "@/modules/google";
import { deleteHouse, leaveHouse, removeMember, restoreHouse } from "@/modules/identity";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { startCalendarWorld, type CalendarWorld } from "./google-calendar-world";

/**
 * The house's plans leave someone's Google Calendar when they leave, are
 * removed or the house is deleted (spec 013, T012; research R9). That the
 * app's actions do both halves is checked in src/app/removal-callers.test.ts.
 */

const HOUSE = "Calendar release";
const fixtures = new Fixtures();
let world: CalendarWorld;
let admin: TestMember;
let ben: TestMember;
let bens: string;

beforeAll(async () => {
  requireSupabaseApi();
  world = await startCalendarWorld(fixtures);
});
afterAll(async () => {
  await world.fake.close();
  await fixtures.cleanUp();
});
/** Two connected adults, each with an appointment in their calendar. */
beforeEach(async () => {
  world.fake.reset();
  for (const level of ["warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
  admin = await world.connectedAdult(HOUSE);
  await sql`update identity.members set role = 'admin' where id = ${admin.memberId}`.execute(
    fixtures.db,
  );
  ben = await fixtures.memberWithLogin(admin.houseId, "adult", "Ben");
  await world.connect(ben);
  await world.appointment(admin, { title: "Hers" });
  bens = await world.appointment(ben, { title: "His" });
  await world.sync(admin);
  expect(world.titlesOf(admin)).toEqual(["Hers"]);
  expect(world.titlesOf(ben)).toEqual(["His"]);
});

const gone = (reason: string) => ({ ended_reason: reason, removal: "done", has_token: false });
const leave = async (tx: Transaction) => {
  await releaseMember(tx, ben.memberId);
  await leaveHouse(tx);
};
const remove = async (tx: Transaction) => {
  await releaseMember(tx, ben.memberId);
  await removeMember(tx, ben.memberId);
};
const deleteIt = (name: string) => async (tx: Transaction) => {
  await releaseHouse(tx);
  await deleteHouse(tx, name);
};

describe("leaving, being removed and deleting the house", () => {
  it("013 AC-6.2 leaving or being removed removes the Homi calendar and forgets the access, and nobody else's", async () => {
    for (const how of ["left", "removed"] as const) {
      if (how === "left") await world.as(ben, leave);
      else {
        ben = await fixtures.memberWithLogin(admin.houseId, "adult", "Ben again");
        await world.connect(ben);
        await world.appointment(ben, { title: "His" });
        await world.sync(ben);
        await world.as(admin, remove);
      }
      expect(await world.connectionOf(ben), how).toMatchObject({ removal: "pending" });
      await world.remove(admin);
      expect(world.calendarsOf(ben), how).toEqual([]);
      expect(await world.connectionOf(ben), how).toMatchObject(gone(how));
    }
    // The other adult's still follows Homi.
    await world.appointment(admin, { title: "Later" });
    await world.sync(admin);
    expect(world.titlesOf(admin)).toEqual(["Hers", "Later"]);
  });

  it("013 AC-6.2 deleting the house removes every adult's Homi calendar, and restoring it leaves them not connected", async () => {
    await world.as(admin, deleteIt(HOUSE));
    await world.remove(admin);
    for (const member of [admin, ben]) {
      expect(world.calendarsOf(member)).toEqual([]);
      expect(await world.connectionOf(member)).toMatchObject(gone("house_deleted"));
    }
    await world.as(admin, (tx) => restoreHouse(tx, admin.houseId));
    expect(await world.as(admin, getCalendarScreen)).toEqual({
      connected: null,
      stopped: null,
      removal: null,
    });
    await world.sync(admin);
    expect(world.calendarsOf(admin)).toEqual([]);
  });

  it("013 AC-6.2 while Google is away the access of someone who left is forgotten after 24 hours", async () => {
    world.fake.setAccountMode(world.accountOf(ben), "failing");
    await world.as(ben, leave);
    await world.remove(admin);
    expect(await world.connectionOf(ben)).toMatchObject({ removal: "pending", has_token: true });
    await world.remove(admin, { clock: () => new Date(Date.now() + 24.1 * 3_600_000) });
    expect(await world.connectionOf(ben)).toMatchObject({ ...gone("left"), removal: "gave_up" });
  });
});

describe("when it's refused, nothing ends", () => {
  it("a house whose name doesn't match, and an adult who isn't an admin", async () => {
    await expect(world.as(admin, deleteIt("Another name"))).rejects.toMatchObject({
      code: "name-mismatch",
    });
    await expect(world.as(ben, deleteIt(HOUSE))).rejects.toMatchObject({ code: "not_allowed" });
    // The only admin can't leave, and Ben can't take somebody else's away.
    await expect(
      world.as(admin, async (tx) => {
        await releaseMember(tx, admin.memberId);
        await leaveHouse(tx);
      }),
    ).rejects.toMatchObject({ code: "last-admin" });
    await expect(world.as(ben, (tx) => releaseMember(tx, admin.memberId))).rejects.toMatchObject({
      code: "not_allowed",
    });

    for (const member of [admin, ben]) {
      expect(await world.connectionOf(member)).toMatchObject({
        ended_reason: null,
        has_token: true,
      });
    }
    await world.change(ben, bens, { title: "Still his" });
    await world.sync(ben);
    expect(world.titlesOf(ben)).toEqual(["Still his"]);
  });
});
