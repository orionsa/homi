import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { SignedInUser } from "@/lib/db/transaction";
import { withUserTransaction } from "@/lib/db/transaction";
import { memberPhotoPath } from "@/lib/photos/paths";
import {
  addKid,
  createHouse,
  finishSetupStep,
  getCurrentMember,
  getSetupChecklist,
  IdentityError,
  mayCreateHouse,
  setMemberPhoto,
  suggestColor,
  updateHouse,
  updateKid,
  updateMyProfile,
} from "@/modules/identity";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 002, T009: creating a house and the setup steps, through the identity
// module as the app calls it (inside a user transaction). T016: house
// settings and the profile.

const fixtures = new Fixtures();
let creator: SignedInUser;
let notAllowed: SignedInUser;
let created: { houseId: string; memberId: string };
let adult: TestMember;

const as = <T>(user: SignedInUser, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(user, step, fixtures.db);
const refusal = (code: string) => new IdentityError(code as IdentityError["code"]);

beforeAll(async () => {
  requireSupabaseApi();
  creator = await fixtures.loginWithoutHouse();
  await fixtures.allowHouseCreation(creator.email!);
  notAllowed = await fixtures.loginWithoutHouse();
});

afterAll(() => fixtures.cleanUp());

describe("creating a house", () => {
  it("002 AC-1.10 not on the allowlist is refused", async () => {
    expect(await as(notAllowed, mayCreateHouse)).toBe(false);
    await expect(
      as(notAllowed, (tx) => createHouse(tx, { name: "Not mine", displayName: "Me", color: 1 })),
    ).rejects.toEqual(refusal("not-on-allowlist"));
    expect(await as(notAllowed, getCurrentMember)).toBeNull();
  });

  it("002 AC-1.2 creating a house makes the creator its only member and admin", async () => {
    expect(await as(creator, mayCreateHouse)).toBe(true);
    expect(await as(creator, suggestColor)).toBe(1);
    created = await as(creator, (tx) =>
      createHouse(tx, {
        name: " Cohen house ",
        emoji: "🏡",
        accentPalette: "rose",
        displayName: "Dana",
        color: 4,
      }),
    );
    fixtures.trackHouse(created.houseId);

    const current = await as(creator, getCurrentMember);
    expect(current?.house).toMatchObject({
      id: created.houseId,
      name: "Cohen house",
      emoji: "🏡",
      accentPalette: "rose",
      coverPhotoPath: null,
    });
    expect(current?.member).toMatchObject({
      id: created.memberId,
      displayName: "Dana",
      color: 4,
      role: "admin",
    });
    const members = await sql<{ n: number }>`
      select count(*)::int as n from identity.members where house_id = ${created.houseId}`.execute(
      fixtures.db,
    );
    expect(members.rows[0]?.n).toBe(1);
  });

  it("002 AC-1.9 a member can't create a second house", async () => {
    await expect(
      as(creator, (tx) => createHouse(tx, { name: "Second", displayName: "Dana", color: 4 })),
    ).rejects.toEqual(refusal("already-in-house"));
  });

  it("refuses bad input before touching the database", async () => {
    const other = await fixtures.loginWithoutHouse();
    await fixtures.allowHouseCreation(other.email!);
    await expect(
      as(other, (tx) => createHouse(tx, { name: "", displayName: "Me", color: 1 })),
    ).rejects.toThrow();
    await expect(
      as(other, (tx) =>
        createHouse(tx, { name: "X", emoji: "two words", displayName: "Me", color: 1 }),
      ),
    ).rejects.toThrow();
    expect(await as(other, getCurrentMember)).toBeNull();
  });
});

describe("the setup checklist", () => {
  beforeAll(async () => {
    adult = await fixtures.memberWithLogin(created.houseId, "adult", "Sam");
  });

  it("002 AC-1.7 the admin starts with 'you' and 'members'; an adult with 'you' only", async () => {
    expect(await as(creator, getSetupChecklist)).toEqual(["you", "members"]);
    expect(await as(adult.user, getSetupChecklist)).toEqual(["you"]);
    expect(await as(notAllowed, getSetupChecklist)).toEqual([]);
  });

  it("002 AC-1.7 finishing a step takes it off, for that member or the whole house", async () => {
    await as(creator, (tx) => finishSetupStep(tx, "you"));
    expect(await as(creator, getSetupChecklist)).toEqual(["members"]);
    expect(await as(adult.user, getSetupChecklist)).toEqual(["you"]);

    await as(creator, (tx) => finishSetupStep(tx, "members"));
    await as(creator, (tx) => finishSetupStep(tx, "members")); // twice is fine
    expect(await as(creator, getSetupChecklist)).toEqual([]);
  });

  it("an adult can't finish the house's members step", async () => {
    await expect(as(adult.user, (tx) => finishSetupStep(tx, "members"))).rejects.toEqual(
      refusal("not-allowed"),
    );
  });

  it("suggests the lowest colour nobody in the house uses", async () => {
    // Dana has 4 and Sam (memberWithLogin) has 2.
    expect(await as(creator, suggestColor)).toBe(1);
    await as(creator, (tx) => updateMyProfile(tx, { color: 1 }));
    expect(await as(creator, suggestColor)).toBe(3);
  });
});

describe("my profile and photo", () => {
  it("a member changes their own name, colour, language and look", async () => {
    const profile = await as(adult.user, (tx) =>
      updateMyProfile(tx, { displayName: " Sam Lee ", color: 9, language: "en", theme: "dark" }),
    );
    expect(profile).toEqual({ displayName: "Sam Lee", color: 9, language: "en", theme: "dark" });
    await expect(
      as(adult.user, (tx) => updateMyProfile(tx, { displayName: "" })),
    ).rejects.toThrow();
  });

  it("a member sets and removes their own photo, but not someone else's", async () => {
    const own = memberPhotoPath(created.houseId, adult.memberId, "image/webp", randomUUID());
    await as(adult.user, (tx) => setMemberPhoto(tx, adult.memberId, own));
    expect((await as(adult.user, getCurrentMember))?.member.photoPath).toBe(own);
    await as(adult.user, (tx) => setMemberPhoto(tx, adult.memberId, null));
    expect((await as(adult.user, getCurrentMember))?.member.photoPath).toBeNull();

    const admins = memberPhotoPath(created.houseId, created.memberId, "image/webp", randomUUID());
    await expect(
      as(adult.user, (tx) => setMemberPhoto(tx, created.memberId, admins)),
    ).rejects.toEqual(refusal("not-allowed"));
    // A path in another member's folder is refused before the database.
    await expect(
      as(adult.user, (tx) => setMemberPhoto(tx, adult.memberId, admins)),
    ).rejects.toEqual(refusal("invalid"));
  });
});

describe("house settings (spec 002, T016)", () => {
  it("002 AC-4.1 an adult or admin changes the house, and every member sees it", async () => {
    await as(adult.user, (tx) =>
      updateHouse(tx, { name: " Beach house ", emoji: "🌊", accentPalette: "rose" }),
    );
    const seen = (await as(creator, getCurrentMember))?.house;
    expect(seen).toMatchObject({ name: "Beach house", emoji: "🌊", accentPalette: "rose" });

    await as(creator, (tx) => updateHouse(tx, { emoji: null, accentPalette: "teal" }));
    expect((await as(adult.user, getCurrentMember))?.house).toMatchObject({
      name: "Beach house",
      emoji: null,
      accentPalette: "teal",
    });
  });

  it("refuses an empty name, a made-up palette, two emoji or nothing at all", async () => {
    for (const input of [
      { name: "  " },
      { accentPalette: "purple" },
      { emoji: "🌊🌊" },
      {},
      { name: "x".repeat(61) },
    ]) {
      await expect(as(adult.user, (tx) => updateHouse(tx, input))).rejects.toThrow();
    }
    expect((await as(creator, getCurrentMember))?.house.name).toBe("Beach house");
  });

  it("a member of another house changes only their own house", async () => {
    const other = await fixtures.houseWithMember("Someone else's house");
    await as(other.user, (tx) => updateHouse(tx, { name: "Renamed" }));
    expect((await as(creator, getCurrentMember))?.house.name).toBe("Beach house");
    expect((await as(other.user, getCurrentMember))?.house.name).toBe("Renamed");
  });

  it("a newcomer without a house is refused", async () => {
    const newcomer = await fixtures.loginWithoutHouse();
    await expect(as(newcomer, (tx) => updateHouse(tx, { name: "Mine" }))).rejects.toEqual(
      refusal("not-allowed"),
    );
  });

  it("002 AC-4.5 an adult can't change a kid's or another adult's profile", async () => {
    const { memberId: kidId } = await as(creator, (tx) =>
      addKid(tx, { displayName: "Kid", color: 4, birthDate: null }),
    );
    await expect(
      as(adult.user, (tx) => updateKid(tx, kidId, { displayName: "Renamed" })),
    ).rejects.toEqual(refusal("not-allowed"));
    // Changing "my profile" only ever changes the caller's own row.
    await as(adult.user, (tx) => updateMyProfile(tx, { displayName: "Only me" }));
    expect((await as(creator, getCurrentMember))?.member.displayName).not.toBe("Only me");
    // Or another member's photo.
    const path = memberPhotoPath(created.houseId, kidId, "image/webp", randomUUID());
    await expect(as(adult.user, (tx) => setMemberPhoto(tx, kidId, path))).rejects.toEqual(
      refusal("not-allowed"),
    );
  });
});
