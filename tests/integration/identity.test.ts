import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withSystemTransaction, withUserTransaction } from "@/lib/db/transaction";
import {
  getCurrentMember,
  getNotificationProfiles,
  listAdults,
  updateMyPreferences,
} from "@/modules/identity";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 001, T017: the identity module's query and command, as the app will
// call them (inside a user transaction).

const fixtures = new Fixtures();
let memberA: TestMember;
let memberB: TestMember;

beforeAll(async () => {
  requireSupabaseApi();
  memberA = await fixtures.houseWithMember("Identity A");
  memberB = await fixtures.houseWithMember("Identity B");
});

afterAll(() => fixtures.cleanUp());

describe("identity module", () => {
  it("getCurrentMember returns the signed-in person's member and house", async () => {
    const current = await withUserTransaction(memberA.user, getCurrentMember, fixtures.db);
    expect(current).toEqual({
      member: {
        id: memberA.memberId,
        displayName: "Identity A adult",
        color: 1,
        role: "adult",
        language: "he",
        theme: "system",
        photoPath: null,
      },
      house: {
        id: memberA.houseId,
        name: "Identity A",
        timeZone: "Asia/Jerusalem",
        accentPalette: "teal",
        look: "ocean",
        emoji: null,
        coverPhotoPath: null,
      },
    });
  });

  it("AC-1.8 getCurrentMember returns null for a login without a house", async () => {
    const login = await fixtures.loginWithoutHouse();
    expect(await withUserTransaction(login, getCurrentMember, fixtures.db)).toBeNull();
  });

  it("AC-1.8 a removed or deleted member counts as having no house", async () => {
    const removed = await fixtures.houseWithMember("Identity removed");
    await sql`update identity.members set removed_at = now() where id = ${removed.memberId}`.execute(
      fixtures.db,
    );
    expect(await withUserTransaction(removed.user, getCurrentMember, fixtures.db)).toBeNull();

    const deleted = await fixtures.houseWithMember("Identity deleted");
    await sql`update identity.members set deleted_at = now() where id = ${deleted.memberId}`.execute(
      fixtures.db,
    );
    expect(await withUserTransaction(deleted.user, getCurrentMember, fixtures.db)).toBeNull();
  });

  it("FR-012 updateMyPreferences changes only the signed-in member's language and theme", async () => {
    const result = await withUserTransaction(
      memberA.user,
      (tx) => updateMyPreferences(tx, { language: "en", theme: "dark" }),
      fixtures.db,
    );
    expect(result).toEqual({ language: "en", theme: "dark" });
    const b = await withUserTransaction(memberB.user, getCurrentMember, fixtures.db);
    expect(b?.member).toMatchObject({ language: "he", theme: "system" });
  });

  it("FR-012 updateMyPreferences refuses bad input before touching the database", async () => {
    await expect(
      withUserTransaction(
        memberA.user,
        (tx) => updateMyPreferences(tx, { role: "admin" }),
        fixtures.db,
      ),
    ).rejects.toThrow();
    await expect(
      withUserTransaction(
        memberA.user,
        (tx) => updateMyPreferences(tx, { language: "fr" }),
        fixtures.db,
      ),
    ).rejects.toThrow();
  });
});

// Spec 008, T002: who notifications may go to, and how to write to them
// (contracts/notifications-module.md; AC-3.10, AC-3.11).
describe("identity lookups for notifications (spec 008)", () => {
  let admin: TestMember;
  let adult: TestMember;
  let kid: string;
  let removed: TestMember;
  let deleted: TestMember;
  let other: TestMember;

  beforeAll(async () => {
    adult = await fixtures.houseWithMember("Lookups A");
    admin = await fixtures.memberWithLogin(adult.houseId, "admin", "Lookups A admin");
    kid = await fixtures.kidIn(adult.houseId, "Lookups A kid");
    removed = await fixtures.removedMemberWithLogin(adult.houseId, "Lookups A removed");
    deleted = await fixtures.memberWithLogin(adult.houseId, "adult", "Lookups A deleted");
    await sql`update identity.members set deleted_at = now() where id = ${deleted.memberId}`.execute(
      fixtures.db,
    );
    await sql`update identity.members set language = 'en' where id = ${admin.memberId}`.execute(
      fixtures.db,
    );
    other = await fixtures.houseWithMember("Lookups B");
    await sql`update identity.houses set time_zone = 'Europe/London' where id = ${other.houseId}`.execute(
      fixtures.db,
    );
  });

  it("listAdults gives the active adults and admins with a login, and leaves out kids, removed and deleted members", async () => {
    const adults = await withUserTransaction(
      adult.user,
      (tx) => listAdults(tx, adult.houseId),
      fixtures.db,
    );
    expect(adults).toEqual([admin.memberId, adult.memberId].sort());
    expect(adults).not.toContain(kid);
    expect(adults).not.toContain(removed.memberId);
    expect(adults).not.toContain(deleted.memberId);
  });

  it("listAdults leaves out other houses' members: nothing in a person's request, theirs in a job", async () => {
    expect(
      await withUserTransaction(adult.user, (tx) => listAdults(tx, other.houseId), fixtures.db),
    ).toEqual([]);
    expect(await withSystemTransaction((tx) => listAdults(tx, other.houseId), fixtures.db)).toEqual(
      [other.memberId],
    );
  });

  it("listAdults gives nobody in a deleted house", async () => {
    const gone = await fixtures.houseWithMember("Lookups deleted house");
    await sql`update identity.houses set deleted_at = now() where id = ${gone.houseId}`.execute(
      fixtures.db,
    );
    expect(await withSystemTransaction((tx) => listAdults(tx, gone.houseId), fixtures.db)).toEqual(
      [],
    );
  });

  it("getNotificationProfiles gives each person's language and house time zone", async () => {
    const profiles = await withUserTransaction(
      adult.user,
      (tx) => getNotificationProfiles(tx, [admin.memberId, adult.memberId, other.memberId]),
      fixtures.db,
    );
    expect(profiles.get(admin.memberId)).toEqual({
      houseId: adult.houseId,
      language: "en",
      timeZone: "Asia/Jerusalem",
    });
    expect(profiles.get(adult.memberId)).toEqual({
      houseId: adult.houseId,
      language: "he",
      timeZone: "Asia/Jerusalem",
    });
    // Another house's member isn't found in a person's request.
    expect(profiles.has(other.memberId)).toBe(false);

    const forJob = await withSystemTransaction(
      (tx) => getNotificationProfiles(tx, [other.memberId]),
      fixtures.db,
    );
    expect(forJob.get(other.memberId)).toEqual({
      houseId: other.houseId,
      language: "he",
      timeZone: "Europe/London",
    });
  });

  it("getNotificationProfiles refuses ids that aren't ids", async () => {
    await expect(
      withSystemTransaction((tx) => getNotificationProfiles(tx, ["not-an-id"]), fixtures.db),
    ).rejects.toThrow();
    expect(
      (await withSystemTransaction((tx) => getNotificationProfiles(tx, []), fixtures.db)).size,
    ).toBe(0);
  });
});
