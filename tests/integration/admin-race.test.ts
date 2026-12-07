import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 002, T003 (AC-3.6, SC-005; research R4): two admins of one house each
// make the other an adult at the same moment. Each change alone leaves an
// admin, so a check that ignores the other would let both through and leave
// the house without one. The house-row lock in identity.keep_an_admin makes
// the second wait for the first, then see it and refuse.

const fixtures = new Fixtures();
let first: TestMember;
let second: TestMember;

beforeAll(async () => {
  requireSupabaseApi();
  const house = await fixtures.houseWithMember("Race house");
  await sql`update identity.members set role = 'admin' where id = ${house.memberId}`.execute(
    fixtures.db,
  );
  first = house;
  second = await fixtures.memberWithLogin(house.houseId, "admin", "Second admin");
});

afterAll(() => fixtures.cleanUp());

/** Waits until some connection is waiting for a lock (the second change). */
async function untilSomeoneWaitsForALock(): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const waiting = await sql<{ n: number }>`
      select count(*)::int as n from pg_stat_activity
      where wait_event_type = 'Lock' and datname = current_database()`.execute(fixtures.db);
    if ((waiting.rows[0]?.n ?? 0) > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("The second change never waited for the first.");
}

describe("a house always has an admin", () => {
  it("002 AC-3.6 two admins demoting each other at once leaves one admin", async () => {
    let releaseFirst = () => {};
    const firstMayCommit = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let firstChanged = () => {};
    const firstHasChanged = new Promise<void>((resolve) => {
      firstChanged = resolve;
    });

    // The first admin makes the second an adult, then holds the transaction open.
    const firstChange = withUserTransaction(
      first.user,
      async (tx) => {
        await sql`update identity.members set role = 'adult' where id = ${second.memberId}`.execute(
          tx,
        );
        firstChanged();
        await firstMayCommit;
      },
      fixtures.db,
    );
    await firstHasChanged;

    // Meanwhile the second admin makes the first an adult: it has to wait.
    const secondChange = withUserTransaction(
      second.user,
      (tx) =>
        sql`update identity.members set role = 'adult' where id = ${first.memberId}`.execute(tx),
      fixtures.db,
    );
    const secondOutcome = secondChange.then(
      () => "allowed",
      (error: unknown) => (error instanceof Error ? error.message : String(error)),
    );
    await untilSomeoneWaitsForALock();

    releaseFirst();
    await firstChange;
    expect(await secondOutcome).toMatch(/^HOMI_LAST_ADMIN/);

    const admins = await sql<{ id: string }>`
      select id from identity.members
      where house_id = ${first.houseId} and role = 'admin' and removed_at is null`.execute(
      fixtures.db,
    );
    expect(admins.rows.map((row) => row.id)).toEqual([first.memberId]);
  });
});
