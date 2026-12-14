import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { createDb } from "@/lib/db/client";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 005, T002 (research R4): the database's own guard for a trip that is
// being finished. One phone finishes the trip while another adds an item, at
// the same moment (two database connections). The add waits for the finish,
// then is refused, so a finished trip never gains an item. T011 tests the
// same race through finishTrip and addItem.

const fixtures = new Fixtures();
const secondPhone = createDb({ connectionString: inject("databaseUrl") });
let member: TestMember;
let tripId: string;

beforeAll(async () => {
  requireSupabaseApi();
  member = await fixtures.houseWithMember("Shopping rules house");
  await sql`select shopping.add_main_list(${member.houseId}::uuid, null)`.execute(fixtures.db);
  const { rows } = await sql<{ id: string }>`
    select id from shopping.trips where house_id = ${member.houseId}`.execute(fixtures.db);
  tripId = rows[0]!.id;
  await sql`
    insert into shopping.trip_items (house_id, trip_id, name, group_key)
    values (${member.houseId}, ${tripId}, 'Milk', 'dairy')`.execute(fixtures.db);
});

afterAll(async () => {
  await fixtures.cleanUp();
  await secondPhone.destroy();
});

describe("a trip being finished (research R4)", () => {
  it("an item added while the trip is being finished waits, then is refused", async () => {
    let addSettled = false;
    let add: Promise<unknown> | undefined;

    await fixtures.db.transaction().execute(async (finish) => {
      await sql`
        update shopping.trips
        set finished_at = now(), finished_by = ${member.memberId}, store_id = gen_random_uuid(),
            must_amount = 1000, not_must_amount = 0
        where id = ${tripId}`.execute(finish);

      add = sql`
        insert into shopping.trip_items (house_id, trip_id, name, group_key)
        values (${member.houseId}, ${tripId}, 'Bread', 'bakery')`
        .execute(secondPhone)
        .finally(() => {
          addSettled = true;
        });
      // The add is still waiting for the finish to commit.
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(addSettled).toBe(false);
    });

    await expect(add).rejects.toThrow(/HOMI_TRIP_FINISHED/);
    const { rows } = await sql<{ name: string }>`
      select name from shopping.trip_items where trip_id = ${tripId}`.execute(fixtures.db);
    expect(rows.map((row) => row.name)).toEqual(["Milk"]);
  });
});
