import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { houseCoverPath } from "@/lib/photos/paths";
import {
  acceptInvite,
  addKid,
  createInvite,
  getCurrentMember,
  IdentityError,
  previewInvite,
  setHouseCover,
} from "@/modules/identity";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 002, T011 (and T010's cover photo) and T012 (joining): invite links,
// kids and the cover, through the identity module as the app calls it.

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

describe("joining with a link", () => {
  const invalid = new IdentityError("invite-invalid");

  it("002 AC-2.3 joining makes an adult and uses the link", async () => {
    const { token } = await as(admin.user, createInvite);
    const newcomer = await fixtures.loginWithoutHouse();

    expect(await as(newcomer, (tx) => previewInvite(tx, token))).toEqual({
      houseName: "Invites house",
      emoji: null,
      inviterName: "Invites admin",
    });

    const joined = await as(newcomer, (tx) => acceptInvite(tx, token, { displayName: " Dana " }));
    expect(joined.houseId).toBe(adult.houseId);
    const current = await as(newcomer, getCurrentMember);
    expect(current?.house.id).toBe(adult.houseId);
    expect(current?.member).toMatchObject({
      id: joined.memberId,
      role: "adult",
      displayName: "Dana",
    });
    // The house's adult has colour 1 and its admin 2: the joiner gets 3.
    expect(current?.member.color).toBe(3);

    const link = await sql<{ used_by: string | null }>`
      select used_by from identity.invites where token_hash = sha256(convert_to(${token}, 'utf8'))`.execute(
      fixtures.db,
    );
    expect(link.rows[0]?.used_by).toBe(joined.memberId);
    // Used up: it shows nothing now, even to the person who used it.
    const someoneElse = await fixtures.loginWithoutHouse();
    expect(await as(someoneElse, (tx) => previewInvite(tx, token))).toBeNull();
  });

  it("002 AC-2.4 expired, cancelled, used, deleted-house and unknown links all look the same", async () => {
    const expired = (await as(admin.user, createInvite)).token;
    const cancelled = (await as(admin.user, createInvite)).token;
    const used = (await as(admin.user, createInvite)).token;
    await sql`update identity.invites set expires_at = now() - interval '1 second'
      where token_hash = sha256(convert_to(${expired}, 'utf8'))`.execute(fixtures.db);
    // Cancelled the way an admin does it (who cancelled is stamped).
    await as(admin.user, (tx) =>
      sql`update identity.invites set cancelled_at = now()
        where token_hash = sha256(convert_to(${cancelled}, 'utf8'))`.execute(tx),
    );
    await as(await fixtures.loginWithoutHouse(), (tx) =>
      acceptInvite(tx, used, { displayName: "First" }),
    );

    const doomed = await fixtures.houseWithMember("Doomed house");
    const doomedAdmin = await fixtures.memberWithLogin(doomed.houseId, "admin", "Doomed admin");
    const ofDeletedHouse = (await as(doomedAdmin.user, createInvite)).token;
    await sql`update identity.houses set deleted_at = now() where id = ${doomed.houseId}`.execute(
      fixtures.db,
    );

    const unknown = "A".repeat(43);
    const malformed = "not a token";
    const newcomer = await fixtures.loginWithoutHouse();
    for (const token of [expired, cancelled, used, ofDeletedHouse, unknown, malformed]) {
      expect(await as(newcomer, (tx) => previewInvite(tx, token))).toBeNull();
      await expect(
        as(newcomer, (tx) => acceptInvite(tx, token, { displayName: "Late" })),
      ).rejects.toEqual(invalid);
    }
    expect(await as(newcomer, getCurrentMember)).toBeNull();
  });

  it("002 AC-2.5 a member can't join another house", async () => {
    const { token } = await as(admin.user, createInvite);
    await expect(
      as(otherHouse.user, (tx) => acceptInvite(tx, token, { displayName: "Other" })),
    ).rejects.toEqual(new IdentityError("already-in-house"));
    expect((await as(otherHouse.user, getCurrentMember))?.house.id).toBe(otherHouse.houseId);
    // The link still works for someone without a house.
    const newcomer = await fixtures.loginWithoutHouse();
    expect(await as(newcomer, (tx) => previewInvite(tx, token))).not.toBeNull();
  });

  it("002 AC-2.6 two people joining with one link: only the first gets in", async () => {
    const { token } = await as(admin.user, createInvite);
    const [first, second] = await Promise.all([
      fixtures.loginWithoutHouse(),
      fixtures.loginWithoutHouse(),
    ]);
    const results = await Promise.allSettled([
      as(first, (tx) => acceptInvite(tx, token, { displayName: "First" })),
      as(second, (tx) => acceptInvite(tx, token, { displayName: "Second" })),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const refused = results.find((result) => result.status === "rejected");
    expect(refused?.reason).toEqual(invalid);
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
