import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { withSystemTransaction } from "@/lib/db/transaction";
import { eraseMember } from "@/modules/google";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { startCalendarWorld, type CalendarWorld } from "./google-calendar-world";

/**
 * Erasing a person (spec 013, T013; research R9): the calendar's part of the
 * account-erasure path (docs/runbooks/account-erasure.md).
 */

const fixtures = new Fixtures();
let world: CalendarWorld;
let anna: TestMember;
let ben: TestMember;

const TABLES = ["calendar_entries", "calendar_tokens", "calendar_connections"] as const;
/** How many rows, and audit entries, each table holds. A house here has one adult. */
async function keptAbout(member: TestMember): Promise<Record<string, [number, number]>> {
  const counts: Record<string, [number, number]> = {};
  for (const table of TABLES) {
    const { rows } = await sql<{ rows: number; entries: number }>`
      select
        (select count(*)::int from ${sql.table(`google.${table}`)}
         where house_id = ${member.houseId}) as rows,
        (select count(*)::int from platform.audit_log
         where house_id = ${member.houseId} and table_name = ${`google.${table}`}) as entries`.execute(
      fixtures.db,
    );
    counts[table] = [rows[0]!.rows, rows[0]!.entries];
  }
  return counts;
}
const NOTHING = {
  calendar_entries: [0, 0],
  calendar_tokens: [0, 0],
  calendar_connections: [0, 0],
};
const erase = (member: TestMember) =>
  withSystemTransaction((tx) => eraseMember(tx, member.memberId), fixtures.db);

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
  anna = await world.connectedAdult("Erased calendar");
  ben = await world.connectedAdult("Other calendar");
  for (const member of [anna, ben]) {
    await world.appointment(member);
    await world.sync(member);
  }
  // Anna has a past too: an earlier account, whose calendar is gone.
  await world.connect(anna, "second");
  await world.remove(anna);
  await world.sync(anna);
  for (const [rows, entries] of Object.values(await keptAbout(anna))) {
    expect(rows).toBeGreaterThan(0);
    expect(entries).toBeGreaterThan(0);
  }
});

describe("erasing a person", () => {
  it("013 AC-6.2 erasing a person removes their Homi calendar, access and records, and nobody else's", async () => {
    const others = await keptAbout(ben);
    await erase(anna);
    // The calendar needs Google: until then only its connection and access are left.
    expect(await keptAbout(anna)).toMatchObject({
      calendar_entries: [0, 0],
      calendar_tokens: [1, expect.any(Number)],
      calendar_connections: [1, expect.any(Number)],
    });
    await world.remove(anna);
    expect(world.calendarsOf(anna, "second")).toEqual([]);
    expect(await keptAbout(anna)).toEqual(NOTHING);

    expect(await keptAbout(ben)).toEqual(others);
    expect(world.titlesOf(ben)).toEqual(["Dentist"]);
    // Nothing left to erase is no problem.
    await erase(anna);
  });

  it("013 AC-6.2 with Google away, what's left is deleted for good after 24 hours", async () => {
    world.fake.setAccountMode(world.accountOf(anna, "second"), "failing");
    await erase(anna);
    await world.remove(anna);
    expect((await keptAbout(anna)).calendar_connections![0]).toBe(1);
    await world.remove(anna, { clock: () => new Date(Date.now() + 24.1 * 3_600_000) });
    expect(await keptAbout(anna)).toEqual(NOTHING);
  });

  it("013 AC-6.2 nobody but the erasure path can erase, not even the person", async () => {
    const before = await keptAbout(anna);
    for (const user of [anna, ben]) {
      await expect(world.as(user, (tx) => eraseMember(tx, anna.memberId))).rejects.toMatchObject({
        code: "42501",
      });
    }
    expect(await keptAbout(anna)).toEqual(before);
  });
});
