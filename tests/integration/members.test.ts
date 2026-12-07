import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import {
  acceptInvite,
  addKid,
  cancelInvite,
  changeRole,
  createInvite,
  getCurrentMember,
  getMemberLabels,
  IdentityError,
  leaveHouse,
  listMembers,
  listPendingInvites,
  previewInvite,
  removeMember,
  updateKid,
} from "@/modules/identity";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 002, T014: managing a house's members through the identity module, as
// the members screens call it (contracts/identity-module.md).

const fixtures = new Fixtures();
let admin: TestMember;
let adult: TestMember;
let otherAdmin: TestMember;

const as = <T>(user: SignedInUser, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(user, step, fixtures.db);

/** The identity error code a step fails with, or "none". */
async function refusal(step: Promise<unknown>): Promise<string> {
  try {
    await step;
    return "none";
  } catch (error) {
    if (error instanceof IdentityError) return error.code;
    throw error;
  }
}

/** A fresh house: an admin who signs in and an adult who signs in. */
async function newHouse(name: string): Promise<{ admin: TestMember; adult: TestMember }> {
  const first = await fixtures.houseWithMember(name);
  await sql`update identity.members set role = 'admin' where id = ${first.memberId}`.execute(
    fixtures.db,
  );
  const second = await fixtures.memberWithLogin(first.houseId, "adult", `${name} second`);
  return { admin: first, adult: second };
}

beforeAll(async () => {
  requireSupabaseApi();
  ({ admin, adult } = await newHouse("Members house"));
  ({ admin: otherAdmin } = await newHouse("Other members house"));
});

afterAll(() => fixtures.cleanUp());

describe("the members list", () => {
  it("002 AC-3.3 every member sees the active members, admins first and kids last", async () => {
    const { memberId: kidId } = await as(admin.user, (tx) =>
      addKid(tx, { displayName: "Noa", color: 5, birthDate: "2019-04-02" }),
    );
    for (const viewer of [admin, adult]) {
      const members = await as(viewer.user, listMembers);
      expect(members.map((m) => [m.displayName, m.role])).toEqual([
        ["Members house adult", "admin"],
        ["Members house second", "adult"],
        ["Noa", "kid"],
      ]);
      const kid = members.find((m) => m.id === kidId)!;
      expect(kid).toMatchObject({ birthDate: "2019-04-02", hasLogin: false, color: 5 });
      expect(members.find((m) => m.id === adult.memberId)?.hasLogin).toBe(true);
    }
    // Another house's admin sees only their own house.
    const others = await as(otherAdmin.user, listMembers);
    expect(others.map((m) => m.id)).not.toContain(kidId);
  });
});

describe("invite links", () => {
  it("002 AC-3.2 cancelling a link stops it", async () => {
    const { token } = await as(admin.user, createInvite);
    const pending = await as(admin.user, listPendingInvites);
    const invite = pending[0]!;
    expect(invite.createdByName).toBe("Members house adult");
    expect(invite.expiresAt.getTime()).toBeGreaterThan(Date.now());

    await as(admin.user, (tx) => cancelInvite(tx, invite.id));
    expect((await as(admin.user, listPendingInvites)).map((i) => i.id)).not.toContain(invite.id);

    const newcomer = await fixtures.loginWithoutHouse();
    expect(await as(newcomer, (tx) => previewInvite(tx, token))).toBeNull();
    expect(
      await refusal(as(newcomer, (tx) => acceptInvite(tx, token, { displayName: "Late" }))),
    ).toBe("invite-invalid");
    // Cancelling it again, or a link of another house, changes nothing.
    expect(await refusal(as(admin.user, (tx) => cancelInvite(tx, invite.id)))).toBe(
      "invite-invalid",
    );
    expect(await refusal(as(otherAdmin.user, (tx) => cancelInvite(tx, invite.id)))).toBe(
      "invite-invalid",
    );
  });

  it("lists only links that still work, newest first", async () => {
    const used = await as(admin.user, createInvite);
    const newcomer = await fixtures.loginWithoutHouse();
    await as(newcomer, (tx) => acceptInvite(tx, used.token, { displayName: "Joined" }));
    await as(admin.user, createInvite);
    await sql`update identity.invites set expires_at = now() - interval '1 minute', created_at = now() - interval '8 days'
              where house_id = ${admin.houseId} and used_at is null and cancelled_at is null`.execute(
      fixtures.db,
    );
    const fresh = await as(admin.user, createInvite);
    const pending = await as(admin.user, listPendingInvites);
    expect(pending).toHaveLength(1);
    const preview = await as(await fixtures.loginWithoutHouse(), (tx) =>
      previewInvite(tx, fresh.token),
    );
    expect(preview).not.toBeNull();
    // The joiner is removed again so the rest of this file sees the house as before.
    const joiner = await as(newcomer, getCurrentMember);
    await as(admin.user, (tx) => removeMember(tx, joiner!.member.id));
  });
});

describe("kids", () => {
  it("002 AC-3.4 an admin edits a kid's name, colour and birth date", async () => {
    const { memberId } = await as(admin.user, (tx) =>
      addKid(tx, { displayName: "Ido", color: 3, birthDate: null }),
    );
    await as(admin.user, (tx) =>
      updateKid(tx, memberId, { displayName: " Ido B ", color: 7, birthDate: "2021-01-15" }),
    );
    const kid = (await as(adult.user, listMembers)).find((m) => m.id === memberId);
    expect(kid).toMatchObject({ displayName: "Ido B", color: 7, birthDate: "2021-01-15" });

    await as(admin.user, (tx) => updateKid(tx, memberId, { birthDate: null }));
    expect(
      (await as(admin.user, listMembers)).find((m) => m.id === memberId)?.birthDate,
    ).toBeNull();

    // A future birth date, or editing an adult as a kid, is refused.
    const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    await expect(
      as(admin.user, (tx) => updateKid(tx, memberId, { birthDate: tomorrow })),
    ).rejects.toThrow();
    expect(
      await refusal(as(admin.user, (tx) => updateKid(tx, adult.memberId, { displayName: "X" }))),
    ).toBe("not-allowed");
  });
});

describe("roles", () => {
  it("002 AC-3.5 a role change applies on the next request", async () => {
    await as(admin.user, (tx) => changeRole(tx, adult.memberId, "admin"));
    expect((await as(adult.user, getCurrentMember))?.member.role).toBe("admin");
    // As an admin now, they can do admin things straight away.
    expect(await refusal(as(adult.user, listPendingInvites))).toBe("none");

    await as(admin.user, (tx) => changeRole(tx, adult.memberId, "adult"));
    expect((await as(adult.user, getCurrentMember))?.member.role).toBe("adult");
    expect(await refusal(as(adult.user, listPendingInvites))).toBe("not-allowed");
  });

  it("kids stay kids, and nobody changes their own role", async () => {
    const { memberId } = await as(admin.user, (tx) =>
      addKid(tx, { displayName: "Tom", color: 4, birthDate: null }),
    );
    expect(await refusal(as(admin.user, (tx) => changeRole(tx, memberId, "admin")))).toBe(
      "not-allowed",
    );
    expect(await refusal(as(admin.user, (tx) => changeRole(tx, admin.memberId, "adult")))).toBe(
      "not-allowed",
    );
    await expect(as(admin.user, (tx) => changeRole(tx, adult.memberId, "kid"))).rejects.toThrow();
  });

  it("002 AC-3.6 the last admin is kept", async () => {
    const house = await newHouse("Last admin house");
    // The only admin can't leave while someone else signs in: make another admin first.
    expect(await refusal(as(house.admin.user, leaveHouse))).toBe("last-admin");
    expect((await as(house.admin.user, getCurrentMember))?.member.role).toBe("admin");

    // With a second admin, the first may leave; the second is then the last.
    await as(house.admin.user, (tx) => changeRole(tx, house.adult.memberId, "admin"));
    await as(house.admin.user, leaveHouse);
    expect(await as(house.admin.user, getCurrentMember)).toBeNull();
    expect(
      (await as(house.adult.user, listMembers)).filter((m) => m.role === "admin"),
    ).toHaveLength(1);
  });
});

describe("removing and leaving", () => {
  it("002 AC-3.7 a removed member's records stay and show as former", async () => {
    const house = await newHouse("Removal house");
    // The adult, made admin, makes an invite link: a record they created.
    await as(house.admin.user, (tx) => changeRole(tx, house.adult.memberId, "admin"));
    await as(house.adult.user, createInvite);
    const { memberId: kidId } = await as(house.admin.user, (tx) =>
      addKid(tx, { displayName: "Kid R", color: 6, birthDate: null }),
    );

    await as(house.admin.user, (tx) => removeMember(tx, house.adult.memberId));
    await as(house.admin.user, (tx) => removeMember(tx, kidId));

    // Gone from the list…
    const ids = (await as(house.admin.user, listMembers)).map((m) => m.id);
    expect(ids).toEqual([house.admin.memberId]);
    // …but their records are kept, and history names them as former members.
    const invites = await sql<{ created_by: string }>`
      select created_by from identity.invites where house_id = ${house.admin.houseId}`.execute(
      fixtures.db,
    );
    expect(invites.rows.map((r) => r.created_by)).toEqual([house.adult.memberId]);
    const labels = await as(house.admin.user, (tx) =>
      getMemberLabels(tx, [house.adult.memberId, kidId, house.admin.memberId, otherAdmin.memberId]),
    );
    expect(labels.get(house.adult.memberId)).toMatchObject({
      name: "Removal house second",
      former: true,
    });
    expect(labels.get(kidId)).toMatchObject({ name: "Kid R", former: true });
    expect(labels.get(house.admin.memberId)?.former).toBe(false);
    expect(labels.has(otherAdmin.memberId)).toBe(false);

    const row = await sql<{ removed_reason: string; removed_by: string }>`
      select removed_reason, removed_by from identity.members where id = ${house.adult.memberId}`.execute(
      fixtures.db,
    );
    expect(row.rows[0]).toEqual({ removed_reason: "removed", removed_by: house.admin.memberId });

    // AC-3.8: the removed person no longer has a house, and sees nothing of it.
    expect(await as(house.adult.user, getCurrentMember)).toBeNull();
    expect(await as(house.adult.user, listMembers)).toEqual([]);
  });

  it("an admin doesn't remove themselves (they leave)", async () => {
    expect(await refusal(as(admin.user, (tx) => removeMember(tx, admin.memberId)))).toBe(
      "not-allowed",
    );
  });

  it("002 AC-3.9 the only member with a login can't leave", async () => {
    const alone = await fixtures.houseWithMember("Alone house");
    await sql`update identity.members set role = 'admin' where id = ${alone.memberId}`.execute(
      fixtures.db,
    );
    await as(alone.user, (tx) => addKid(tx, { displayName: "Kid A", color: 2, birthDate: null }));
    expect(await refusal(as(alone.user, leaveHouse))).toBe("only-login");
    expect(await as(alone.user, getCurrentMember)).not.toBeNull();
  });

  it("002 AC-3.9 an adult leaves and is recorded as having left", async () => {
    const house = await newHouse("Leaving house");
    await as(house.adult.user, leaveHouse);
    expect(await as(house.adult.user, getCurrentMember)).toBeNull();
    const row = await sql<{ removed_reason: string; removed_by: string }>`
      select removed_reason, removed_by from identity.members where id = ${house.adult.memberId}`.execute(
      fixtures.db,
    );
    expect(row.rows[0]).toEqual({ removed_reason: "left", removed_by: house.adult.memberId });
  });
});

describe("who may manage members (SC-004)", () => {
  it("002 AC-6.1 an adult is refused every admin action", async () => {
    const { memberId: kidId } = await as(admin.user, (tx) =>
      addKid(tx, { displayName: "Guarded", color: 8, birthDate: null }),
    );
    const { token } = await as(admin.user, createInvite);
    const inviteId = (await as(admin.user, listPendingInvites)).find(Boolean)!.id;
    const newcomer = await fixtures.loginWithoutHouse();

    // Each attempt, and whether it aims at this house's records (another
    // house's admin may of course make links and add kids in their own house).
    const attempts: [string, boolean, (user: SignedInUser) => Promise<unknown>][] = [
      ["create an invite", false, (user) => as(user, createInvite)],
      ["list pending invites", false, (user) => as(user, listPendingInvites)],
      ["cancel an invite", true, (user) => as(user, (tx) => cancelInvite(tx, inviteId))],
      [
        "add a kid",
        false,
        (user) => as(user, (tx) => addKid(tx, { displayName: "X", color: 1, birthDate: null })),
      ],
      ["edit a kid", true, (user) => as(user, (tx) => updateKid(tx, kidId, { displayName: "X" }))],
      ["make an admin", true, (user) => as(user, (tx) => changeRole(tx, adult.memberId, "admin"))],
      ["make an adult", true, (user) => as(user, (tx) => changeRole(tx, admin.memberId, "adult"))],
      ["remove a kid", true, (user) => as(user, (tx) => removeMember(tx, kidId))],
      ["remove the admin", true, (user) => as(user, (tx) => removeMember(tx, admin.memberId))],
    ];
    for (const [who, user, onlyTargeted] of [
      ["an adult", adult.user, false],
      ["another house's admin", otherAdmin.user, true],
      ["a newcomer", newcomer, false],
    ] as const) {
      for (const [what, targeted, attempt] of attempts) {
        if (onlyTargeted && !targeted) continue;
        const code = await refusal(attempt(user));
        expect(`${who} trying to ${what}: ${code}`).toMatch(/: (not-allowed|invite-invalid)$/);
      }
    }

    // Nothing changed.
    const members = await as(admin.user, listMembers);
    expect(members.find((m) => m.id === kidId)?.displayName).toBe("Guarded");
    expect(members.find((m) => m.id === admin.memberId)?.role).toBe("admin");
    expect(members.find((m) => m.id === adult.memberId)?.role).toBe("adult");
    expect(await as(newcomer, (tx) => previewInvite(tx, token))).not.toBeNull();
  });
});
