import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withSystemTransaction } from "@/lib/db/transaction";
import { monthOf, todayIn } from "@/lib/months";
import { disconnectDrive, eraseMember } from "@/modules/google";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";
import { night, startGoogleWorld, type GoogleWorld, type MoneyMember } from "./google-world";

/**
 * Erasing a person (spec 011, T016): the google part of the account-erasure
 * path (docs/runbooks/account-erasure.md).
 */

const fixtures = new Fixtures();
const T = monthOf(todayIn("Asia/Jerusalem"));
let world: GoogleWorld;
let anna: MoneyMember;
let ben: MoneyMember;

const TABLES = ["export_runs", "spreadsheets", "drive_tokens", "drive_connections"] as const;

/** How many rows, and audit entries, each google table holds about someone. */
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
const erase = (member: TestMember) =>
  withSystemTransaction((tx) => eraseMember(tx, member.memberId), fixtures.db);

beforeAll(async () => {
  requireSupabaseApi();
  world = await startGoogleWorld(fixtures);
  // Houses of one adult each, so a house's rows are that adult's.
  anna = await world.keptHouse("Erased house", T);
  ben = await world.keptHouse("Other house", T);
  // Anna has a past too: a refresh, an earlier account, and the one she has now.
  await world.runJob(night(1), [anna]);
  await world.as(anna.user, disconnectDrive);
  await world.connect(anna, "second");
});
afterAll(async () => {
  await world.fake.close();
  await fixtures.cleanUp();
});

describe("eraseMember", () => {
  it("011 AC-6.4 nobody but the erasure path can erase, not even the person", async () => {
    const before = await keptAbout(anna);
    for (const user of [anna.user, ben.user]) {
      await expect(world.as(user, (tx) => eraseMember(tx, anna.memberId))).rejects.toMatchObject({
        code: "42501",
      });
    }
    expect(await keptAbout(anna)).toEqual(before);
  });

  it("011 AC-6.4 erasing a person removes their connections, tokens, spreadsheets' records, runs and audit entries, and nobody else's", async () => {
    for (const [rows, entries] of Object.values(await keptAbout(anna))) {
      expect(rows).toBeGreaterThan(0);
      expect(entries).toBeGreaterThan(0);
    }
    const files = structuredClone(world.filesOf(anna));
    const others = await keptAbout(ben);
    await erase(anna);
    expect(await keptAbout(anna)).toEqual({
      export_runs: [0, 0],
      spreadsheets: [0, 0],
      drive_tokens: [0, 0],
      drive_connections: [0, 0],
    });
    expect(await keptAbout(ben)).toEqual(others);
    // The spreadsheet in their own Drive is theirs, and stays.
    expect(files).toHaveLength(1);
    expect(world.filesOf(anna)).toEqual(files);
    // Someone without any of it is no problem.
    await erase(anna);
  });
});
