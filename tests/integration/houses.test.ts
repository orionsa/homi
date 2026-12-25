import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { SignedInUser } from "@/lib/db/transaction";
import { withUserTransaction } from "@/lib/db/transaction";
import { memberPhotoPath } from "@/lib/photos/paths";
import {
  acceptInvite,
  addKid,
  createHouse,
  createInvite,
  deleteHouse,
  finishSetupStep,
  getCurrentMember,
  getSetupChecklist,
  IdentityError,
  listMembers,
  listRestorableHouses,
  mayCreateHouse,
  previewInvite,
  restoreHouse,
  setMemberPhoto,
  suggestColor,
  updateHouse,
  updateKid,
  updateMyProfile,
} from "@/modules/identity";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 002, T009: creating a house and the setup steps, through the identity
// module as the app calls it (inside a user transaction). T016: house
// settings and the profile. T017: deleting and restoring a house.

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
      look: "ocean",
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
    // Spec 003 adds the house's "money" step for admins (shown while money is
    // released), spec 005 "shopping", and spec 008 everyone's own "notifications".
    expect(await as(creator, getSetupChecklist)).toEqual([
      "you",
      "members",
      "money",
      "shopping",
      "notifications",
    ]);
    expect(await as(adult.user, getSetupChecklist)).toEqual(["you", "notifications"]);
    expect(await as(notAllowed, getSetupChecklist)).toEqual([]);
  });

  it("002 AC-1.7 finishing a step takes it off, for that member or the whole house", async () => {
    await as(creator, (tx) => finishSetupStep(tx, "you"));
    expect(await as(creator, getSetupChecklist)).toEqual([
      "members",
      "money",
      "shopping",
      "notifications",
    ]);
    expect(await as(adult.user, getSetupChecklist)).toEqual(["you", "notifications"]);

    await as(creator, (tx) => finishSetupStep(tx, "members"));
    await as(creator, (tx) => finishSetupStep(tx, "members")); // twice is fine
    expect(await as(creator, getSetupChecklist)).toEqual(["money", "shopping", "notifications"]);
    await as(creator, (tx) => finishSetupStep(tx, "money"));
    expect(await as(creator, getSetupChecklist)).toEqual(["shopping", "notifications"]);
    await as(creator, (tx) => finishSetupStep(tx, "shopping"));
    expect(await as(creator, getSetupChecklist)).toEqual(["notifications"]);
    // The personal step is the member's own: the adult still has theirs.
    await as(creator, (tx) => finishSetupStep(tx, "notifications"));
    expect(await as(creator, getSetupChecklist)).toEqual([]);
    expect(await as(adult.user, getSetupChecklist)).toEqual(["you", "notifications"]);
  });

  it("an adult can't finish the house's members step", async () => {
    await expect(as(adult.user, (tx) => finishSetupStep(tx, "members"))).rejects.toEqual(
      refusal("not-allowed"),
    );
    await expect(as(adult.user, (tx) => finishSetupStep(tx, "money"))).rejects.toEqual(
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

  it("012 AC-2.4 a house is on Ocean until an adult changes it, and keeps its accent colour", async () => {
    const colours = async () => {
      const house = (await as(creator, getCurrentMember))!.house;
      return [house.look, house.accentPalette];
    };
    await as(creator, (tx) => updateHouse(tx, { accentPalette: "amber" }));
    expect(await colours()).toEqual(["ocean", "amber"]);
    // An adult who isn't an admin; the other member sees it.
    await as(adult.user, (tx) => updateHouse(tx, { look: "night" }));
    expect(await colours()).toEqual(["night", "amber"]);
    // Saving the accent colour (today's design) leaves the look alone too.
    await as(adult.user, (tx) => updateHouse(tx, { accentPalette: "teal" }));
    expect(await colours()).toEqual(["night", "teal"]);
  });

  it("012 AC-2.5 a kid's and an outsider's change is refused", async () => {
    // A kid has no login, so what's tried is their member id as if it were one.
    const { memberId: kidId } = await as(creator, (tx) =>
      addKid(tx, { displayName: "Look kid", color: 7, birthDate: null }),
    );
    const { rows } = await sql<{ user_id: string | null }>`
      select user_id from identity.members where id = ${kidId}`.execute(fixtures.db);
    expect(rows[0]?.user_id).toBeNull();
    await expect(
      as({ id: kidId, email: null }, (tx) => updateHouse(tx, { look: "ocean" })),
    ).rejects.toEqual(refusal("not-allowed"));

    const newcomer = await fixtures.loginWithoutHouse();
    await expect(as(newcomer, (tx) => updateHouse(tx, { look: "ocean" }))).rejects.toEqual(
      refusal("not-allowed"),
    );
    // Someone in another house changes only their own.
    const other = await fixtures.houseWithMember("Another look house");
    await as(other.user, (tx) => updateHouse(tx, { look: "ocean" }));
    expect((await as(creator, getCurrentMember))?.house.look).toBe("night");
  });

  it("012 AC-2.3 a house can be created with a look", async () => {
    const person = await fixtures.loginWithoutHouse();
    await fixtures.allowHouseCreation(person.email);
    const { houseId } = await as(person, (tx) =>
      createHouse(tx, { name: "Night house", look: "night", displayName: "Noa", color: 2 }),
    );
    fixtures.trackHouse(houseId);
    expect((await as(person, getCurrentMember))?.house).toMatchObject({
      look: "night",
      accentPalette: "teal",
    });
  });

  it("refuses an empty name, a made-up palette or look, two emoji or nothing at all", async () => {
    for (const input of [
      { name: "  " },
      { accentPalette: "purple" },
      { look: "teal" },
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

describe("deleting and restoring a house (spec 002, T017)", () => {
  /** A house with an admin and an adult who sign in, and a kid. */
  async function houseToDelete(name: string) {
    const admin = await fixtures.houseWithMember(name);
    await sql`update identity.members set role = 'admin' where id = ${admin.memberId}`.execute(
      fixtures.db,
    );
    const member = await fixtures.memberWithLogin(admin.houseId, "adult", `${name} second`);
    const { memberId: kidId } = await as(admin.user, (tx) =>
      addKid(tx, { displayName: `${name} kid`, color: 3, birthDate: null }),
    );
    return { admin, adult: member, kidId, name };
  }

  it("002 AC-5.1 deleting needs the house's exact name", async () => {
    const house = await houseToDelete("Exact name house");
    for (const typed of ["exact name house", "Exact name", "", "Exact name house!"]) {
      await expect(as(house.admin.user, (tx) => deleteHouse(tx, typed))).rejects.toEqual(
        refusal("name-mismatch"),
      );
    }
    expect(await as(house.admin.user, getCurrentMember)).not.toBeNull();
  });

  it("002 AC-5.6 an adult, another house or a newcomer can't delete the house", async () => {
    const house = await houseToDelete("Guarded house");
    await expect(as(house.adult.user, (tx) => deleteHouse(tx, "Guarded house"))).rejects.toEqual(
      refusal("not-allowed"),
    );
    const newcomer = await fixtures.loginWithoutHouse();
    await expect(as(newcomer, (tx) => deleteHouse(tx, "Guarded house"))).rejects.toEqual(
      refusal("not-allowed"),
    );
    // Even through the table itself, an adult is refused by the database.
    await expect(
      as(house.adult.user, (tx) =>
        sql`update identity.houses set deleted_at = now() where id = ${house.admin.houseId}`.execute(
          tx,
        ),
      ),
    ).rejects.toThrow();
    expect((await as(house.admin.user, getCurrentMember))?.house.name).toBe("Guarded house");
  });

  it("002 AC-5.2 deleting hides the house, frees its members and stops its links", async () => {
    const house = await houseToDelete("Deleted house");
    const { token } = await as(house.admin.user, createInvite);
    await as(house.admin.user, (tx) => deleteHouse(tx, " Deleted house "));

    expect(await as(house.admin.user, getCurrentMember)).toBeNull();
    expect(await as(house.adult.user, getCurrentMember)).toBeNull();
    expect(await as(house.adult.user, listMembers)).toEqual([]);
    const newcomer = await fixtures.loginWithoutHouse();
    expect(await as(newcomer, (tx) => previewInvite(tx, token))).toBeNull();
    // Nothing is erased: the house and its members are kept, marked.
    const kept = await sql<{ n: number }>`
      select count(*)::int as n from identity.members
      where house_id = ${house.admin.houseId} and removed_reason = 'house_deleted'`.execute(
      fixtures.db,
    );
    expect(kept.rows[0]?.n).toBe(3);
  });

  it("002 AC-5.3 a former admin restores the house as it was", async () => {
    const house = await houseToDelete("Restored house");
    await as(house.admin.user, (tx) => deleteHouse(tx, "Restored house"));

    // Offered to the admin, not to the adult.
    expect((await as(house.admin.user, listRestorableHouses)).map((h) => h.name)).toEqual([
      "Restored house",
    ]);
    expect(await as(house.adult.user, listRestorableHouses)).toEqual([]);
    await expect(
      as(house.adult.user, (tx) => restoreHouse(tx, house.admin.houseId)),
    ).rejects.toEqual(refusal("not-restorable"));

    await as(house.admin.user, (tx) => restoreHouse(tx, house.admin.houseId));
    const back = await as(house.admin.user, getCurrentMember);
    expect(back).toMatchObject({ member: { role: "admin" }, house: { name: "Restored house" } });
    expect((await as(house.admin.user, listMembers)).map((m) => [m.displayName, m.role])).toEqual([
      ["Restored house adult", "admin"],
      ["Restored house second", "adult"],
      ["Restored house kid", "kid"],
    ]);
    // Restoring again changes nothing; the offer is gone.
    await as(house.admin.user, (tx) => restoreHouse(tx, house.admin.houseId));
    expect(await as(house.admin.user, listRestorableHouses)).toEqual([]);
  });

  it("002 AC-5.4 restoring brings back members without a house; the others stay former", async () => {
    const house = await houseToDelete("Moved on house");
    const stayer = await fixtures.memberWithLogin(house.admin.houseId, "adult", "Stayer");
    await as(house.admin.user, (tx) => deleteHouse(tx, "Moved on house"));

    // The adult joins another house meanwhile.
    const other = await fixtures.houseWithMember("Their new house");
    await sql`update identity.members set role = 'admin' where id = ${other.memberId}`.execute(
      fixtures.db,
    );
    const { token } = await as(other.user, createInvite);
    await as(house.adult.user, (tx) => acceptInvite(tx, token, { displayName: "Moved" }));

    await as(house.admin.user, (tx) => restoreHouse(tx, house.admin.houseId));
    const names = (await as(house.admin.user, listMembers)).map((m) => m.displayName);
    expect(names).toContain("Stayer");
    expect(names).toContain("Moved on house kid");
    expect(names).not.toContain("Moved on house second");
    expect((await as(stayer.user, getCurrentMember))?.house.name).toBe("Moved on house");
    expect((await as(house.adult.user, getCurrentMember))?.house.name).toBe("Their new house");
  });

  it("002 AC-5.5 no restore offered after 30 days", async () => {
    const house = await houseToDelete("Old house");
    await as(house.admin.user, (tx) => deleteHouse(tx, "Old house"));
    // As if it was deleted 31 days ago (the house and its members, together).
    await sql`
      with old as (select now() - interval '31 days' as at)
      update identity.houses set deleted_at = (select at from old) where id = ${house.admin.houseId}`.execute(
      fixtures.db,
    );
    await sql`
      update identity.members m set removed_at = h.deleted_at
      from identity.houses h
      where h.id = m.house_id and m.house_id = ${house.admin.houseId}`.execute(fixtures.db);

    expect(await as(house.admin.user, listRestorableHouses)).toEqual([]);
    await expect(
      as(house.admin.user, (tx) => restoreHouse(tx, house.admin.houseId)),
    ).rejects.toEqual(refusal("not-restorable"));
    expect(await as(house.admin.user, getCurrentMember)).toBeNull();
  });
});
