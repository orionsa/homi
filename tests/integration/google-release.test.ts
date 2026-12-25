import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { monthOf, todayIn } from "@/lib/months";
import { disconnectDrive, releaseMember } from "@/modules/google";
import { leaveHouse, removeMember } from "@/modules/identity";

import type { FakeGoogle } from "../fakes/google-server";
import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { night, startGoogleWorld, type GoogleWorld, type MoneyMember } from "./google-world";

/**
 * Homi forgets someone's Google Drive when they disconnect, leave or are
 * removed (spec 011, T014; research R4, R11). That the leave and remove
 * actions do it is checked in src/app/removal-callers.test.ts.
 */

const fixtures = new Fixtures();
const T = monthOf(todayIn("Asia/Jerusalem"));
let world: GoogleWorld;
let fake: FakeGoogle;

/** A connected adult with a kept spreadsheet, and an admin who can remove them. */
async function keptWithAdmin(name: string): Promise<{ member: MoneyMember; admin: TestMember }> {
  const member = await world.keptHouse(name, T);
  return { member, admin: await fixtures.memberWithLogin(member.houseId, "admin", "The admin") };
}
/** What Homi still holds, read as the database's owner. */
const heldOf = async (member: TestMember) =>
  (
    await sql<{ reason: string | null; ended: boolean; token: boolean; kept: boolean }>`
      select c.ended_reason as reason, c.ended_at is not null as ended,
        t.secret is not null as token,
        exists (select from google.spreadsheets s
                where s.member_id = c.member_id and s.keep_up_to_date) as kept
      from google.drive_connections c join google.drive_tokens t on t.connection_id = c.id
      where c.member_id = ${member.memberId} order by c.created_at`.execute(fixtures.db)
  ).rows;
const forgotten = (reason: string) => [{ reason, ended: true, token: false, kept: false }];
const STILL_HELD = [{ reason: null, ended: false, token: true, kept: true }];

beforeAll(async () => {
  requireSupabaseApi();
  world = await startGoogleWorld(fixtures);
  fake = world.fake;
});
afterAll(async () => {
  await fake.close();
  await fixtures.cleanUp();
});
beforeEach(() => {
  fake.setMode("ok");
  for (const level of ["info", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation(() => undefined);
  }
});

describe("forgetting someone's Google Drive (spec 011, User Story 6)", () => {
  it("011 AC-6.3 leaving or being removed ends the connection, empties the token and stops the copy", async () => {
    for (const how of ["left", "removed"] as const) {
      const { member, admin } = await keptWithAdmin(`Member ${how} house`);
      const file = structuredClone(world.filesOf(member));
      if (how === "left") {
        await world.as(member.user, async (tx) => {
          await releaseMember(tx, member.memberId);
          await leaveHouse(tx);
        });
      } else {
        await world.as(admin.user, async (tx) => {
          await releaseMember(tx, member.memberId);
          await removeMember(tx, member.memberId);
        });
      }
      expect(await heldOf(member), how).toEqual(forgotten(how));
      await world.runJob(night(1), [member]);
      expect(await world.refreshesOf(member), how).toEqual([]);
      // Their spreadsheet is still in their Drive, as it was.
      expect(world.filesOf(member), how).toEqual(file);
    }
  });

  it("a removal that fails leaves the connection as it was", async () => {
    const { member, admin } = await keptWithAdmin("Failed removal house");
    await expect(
      world.as(admin.user, async (tx) => {
        await releaseMember(tx, member.memberId);
        throw new Error("The removal failed");
      }),
    ).rejects.toThrow("The removal failed");
    expect(await heldOf(member)).toEqual(STILL_HELD);
  });

  it("only an admin of the house, or the member, can release someone", async () => {
    const { member } = await keptWithAdmin("Refused release house");
    const adult = await fixtures.memberWithLogin(member.houseId, "adult", "An adult");
    const stranger = await fixtures.houseWithMember("Another release house");
    for (const other of [adult, stranger]) {
      await expect(
        world.as(other.user, (tx) => releaseMember(tx, member.memberId)),
      ).rejects.toMatchObject({ code: "not_allowed" });
    }
    expect(await heldOf(member)).toEqual(STILL_HELD);
  });

  it("011 AC-6.5 disconnecting turns off Keep it up to date, forgets the access and leaves the spreadsheets", async () => {
    const member = await world.keptHouse("Disconnect house", T);
    const files = structuredClone(world.filesOf(member));
    fake.calls.length = 0;
    await world.as(member.user, disconnectDrive);
    expect(await heldOf(member)).toEqual(forgotten("disconnected"));
    expect(await world.screenOf(member.user)).toMatchObject({ connected: null, accessLost: false });
    await world.runJob(night(1), [member]);
    expect(world.filesOf(member)).toEqual(files);
    // Google heard nothing at all: it isn't asked to revoke anything either (research R4).
    expect(fake.calls).toEqual([]);
    // Twice is no problem, and connecting again works.
    await world.as(member.user, disconnectDrive);
    await world.connect(member);
    expect(await world.screenOf(member.user)).toMatchObject({
      connected: { email: world.accountOf(member) },
    });
  });

  it("a refresh or an export already going writes nothing after the release", async () => {
    const { member, admin } = await keptWithAdmin("Mid-refresh house");
    const release = () =>
      world.as(admin.user, async (tx) => {
        await releaseMember(tx, member.memberId);
        await removeMember(tx, member.memberId);
      });
    const file = structuredClone(world.filesOf(member));
    await world.runJob(night(1), [member], {
      client: {
        ...world.client,
        // Google is slow, and meanwhile the member is removed.
        fileState: async (...args) => {
          const state = await world.client.fileState(...args);
          await release();
          return state;
        },
      },
    });
    expect(world.filesOf(member)).toEqual(file);

    const other = await world.houseWithMoney("Mid-export house", T);
    await world.finish(await world.start(other.user), other.user, {
      ...world.client,
      accessToken: async (token) => {
        const access = await world.client.accessToken(token);
        await world.as(other.user, disconnectDrive);
        return access;
      },
    });
    // Not even one in the trash.
    expect(world.filesOf(other)).toEqual([]);
  });
});
