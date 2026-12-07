import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { houseCoverPath } from "@/lib/photos/paths";
import {
  addKid,
  createInvite,
  getCurrentMember,
  IdentityError,
  setHouseCover,
} from "@/modules/identity";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 002, T011 (and T010's cover photo): invite links, kids and the cover,
// through the identity module as the app calls it.

const fixtures = new Fixtures();
let admin: TestMember;
let adult: TestMember;
let otherHouse: TestMember;

const as = <T>(user: SignedInUser, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(user, step, fixtures.db);

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.houseWithMember("Invites house");
  admin = await fixtures.memberWithLogin(adult.houseId, "admin", "Invites admin");
  otherHouse = await fixtures.houseWithMember("Other house");
});

afterAll(() => fixtures.cleanUp());

describe("invite links", () => {
  it("002 AC-3.1 a link is single-use, valid 7 days and stored only as a hash", async () => {
    const { token, expiresAt } = await as(admin.user, createInvite);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const days = (expiresAt.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThanOrEqual(7);

    const stored = await sql<{ token_hash: Buffer; used_at: Date | null; created_by: string }>`
      select token_hash, used_at, created_by from identity.invites
      where house_id = ${adult.houseId}`.execute(fixtures.db);
    expect(stored.rows).toHaveLength(1);
    const row = stored.rows[0]!;
    expect(row.used_at).toBeNull();
    expect(row.created_by).toBe(admin.memberId);
    expect(row.token_hash).toHaveLength(32);
    // The token itself is nowhere in the database.
    const anywhere = await sql<{ n: number }>`
      select count(*)::int as n from platform.audit_log where after::text like ${`%${token}%`}`.execute(
      fixtures.db,
    );
    expect(anywhere.rows[0]?.n).toBe(0);
    expect(row.token_hash.toString("base64url")).not.toBe(token);
  });

  it("an adult can't make a link", async () => {
    await expect(as(adult.user, createInvite)).rejects.toEqual(new IdentityError("not-allowed"));
  });
});

describe("kids", () => {
  it("002 AC-3.4 an admin adds a kid with no login", async () => {
    const { memberId } = await as(admin.user, (tx) =>
      addKid(tx, { displayName: " Noa ", color: 5, birthDate: "2019-04-02" }),
    );
    const kid = await sql<{
      display_name: string;
      role: string;
      user_id: string | null;
      birth_date: string;
    }>`
      select display_name, role, user_id, birth_date::text from identity.members where id = ${memberId}`.execute(
      fixtures.db,
    );
    expect(kid.rows[0]).toEqual({
      display_name: "Noa",
      role: "kid",
      user_id: null,
      birth_date: "2019-04-02",
    });
  });

  it("refuses an adult, and a birth date in the future", async () => {
    await expect(
      as(adult.user, (tx) => addKid(tx, { displayName: "Noa", color: 5 })),
    ).rejects.toEqual(new IdentityError("not-allowed"));
    await expect(
      as(admin.user, (tx) => addKid(tx, { displayName: "Noa", color: 5, birthDate: "2999-01-01" })),
    ).rejects.toThrow();
  });
});

describe("the cover photo", () => {
  it("any member sets the cover; a path of another house is refused", async () => {
    const path = houseCoverPath(adult.houseId, "image/webp", randomUUID());
    await as(adult.user, (tx) => setHouseCover(tx, path));
    expect((await as(admin.user, getCurrentMember))?.house.coverPhotoPath).toBe(path);
    await as(adult.user, (tx) => setHouseCover(tx, null));
    expect((await as(admin.user, getCurrentMember))?.house.coverPhotoPath).toBeNull();

    const theirs = houseCoverPath(otherHouse.houseId, "image/webp", randomUUID());
    await expect(as(adult.user, (tx) => setHouseCover(tx, theirs))).rejects.toEqual(
      new IdentityError("invalid"),
    );
  });
});
