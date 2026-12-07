import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import { getCurrentMember, updateMyPreferences } from "@/modules/identity";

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
