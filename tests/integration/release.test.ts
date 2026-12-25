/**
 * Release switches against the real table (spec 001, T028; research R11).
 *
 * Reads `platform.release_switches` as a signed-in person would, through the
 * same helper the app uses. Changes the `foundation` row inside its own
 * transactions and puts it back afterwards.
 */
import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { createDb, type Database } from "@/lib/db/client";
import { withUserTransaction } from "@/lib/db/transaction";
import { FEATURES, readReleaseSwitch, readReleaseSwitches } from "@/lib/release";

let db: Database;
let original: boolean;
const user = { id: randomUUID(), email: "member@example.com" };

/** Every feature with a switch row. `look` gets its row in spec 012's T012. */
const SWITCHED = FEATURES.filter((feature) => feature !== "look");

async function setFoundation(enabled: boolean): Promise<void> {
  await sql`update platform.release_switches set enabled_in_production = ${enabled}
    where feature = 'foundation'`.execute(db);
}

beforeAll(async () => {
  db = createDb({ connectionString: inject("databaseUrl") });
  const { rows } = await sql<{ enabled: boolean }>`
    select enabled_in_production as enabled from platform.release_switches
    where feature = 'foundation'`.execute(db);
  original = rows[0]!.enabled;
});

afterAll(async () => {
  await setFoundation(original);
  await db.destroy();
});

describe("readReleaseSwitch", () => {
  it("AC-7.6 the foundation switch exists and starts off", async () => {
    const { rows } = await sql<{ enabled: boolean }>`
      select enabled_in_production as enabled from platform.release_switches
      where feature = 'foundation'`.execute(db);
    expect(rows).toHaveLength(1);
    // The migration's value: only the product owner turns it on, in production.
    expect(original).toBe(false);
  });

  it("AC-7.6 reads a real row as a signed-in person, and sees a flip at once", async () => {
    await setFoundation(false);
    expect(await withUserTransaction(user, (tx) => readReleaseSwitch(tx, "foundation"), db)).toBe(
      false,
    );
    await setFoundation(true);
    expect(await withUserTransaction(user, (tx) => readReleaseSwitch(tx, "foundation"), db)).toBe(
      true,
    );
  });

  it("AC-7.6 signed-in people can't flip a switch", async () => {
    const attempt = withUserTransaction(
      user,
      (tx) =>
        sql`update platform.release_switches set enabled_in_production = true
          where feature = 'foundation'`.execute(tx),
      db,
    );
    await expect(attempt).rejects.toThrow(/permission denied/);
  });
});

describe("readReleaseSwitches (spec 006, T006)", () => {
  it("006 T006 reads every switch in one query, as a signed-in person, and sees a flip at once", async () => {
    await setFoundation(false);
    const before = await withUserTransaction(user, readReleaseSwitches, db);
    expect([...before.keys()].sort()).toEqual([...SWITCHED].sort());
    expect(before.get("foundation")).toBe(false);

    await setFoundation(true);
    const after = await withUserTransaction(user, readReleaseSwitches, db);
    expect(after.get("foundation")).toBe(true);
  });
});

describe("the switches", () => {
  it("every feature in FEATURES has its switch row (spec 005 adds shopping, spec 007 tasks, spec 008 notifications, spec 009 dashboard, spec 010 documents, spec 011 export, off), except look until spec 012's T012", async () => {
    const { rows } = await sql<{ feature: string; enabled: boolean }>`
      select feature, enabled_in_production as enabled from platform.release_switches`.execute(db);
    for (const feature of SWITCHED) {
      expect(
        rows.map((row) => row.feature),
        feature,
      ).toContain(feature);
    }
    // The migration adds it off; only the product owner turns it on, in production.
    expect(rows.find((row) => row.feature === "shopping")?.enabled).toBe(false);
    expect(rows.find((row) => row.feature === "tasks")?.enabled).toBe(false);
    expect(rows.find((row) => row.feature === "notifications")?.enabled).toBe(false);
    expect(rows.find((row) => row.feature === "dashboard")?.enabled).toBe(false);
    expect(rows.find((row) => row.feature === "documents")?.enabled).toBe(false);
    expect(rows.find((row) => row.feature === "export")?.enabled).toBe(false);
  });
});
