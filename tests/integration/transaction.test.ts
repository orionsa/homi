/**
 * The transaction helpers (spec 001, T007; research R2).
 *
 * Uses a throwaway table in its own schema, created before the tests and
 * dropped after, because no Homi tables exist yet at this point.
 */
import { randomUUID } from "node:crypto";

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { createDb, type Database } from "@/lib/db/client";
import { withSystemTransaction, withUserTransaction, type Transaction } from "@/lib/db/transaction";

const FIXTURE_SCHEMA = "integration_fixtures";

let db: Database;

beforeAll(async () => {
  db = createDb({ connectionString: inject("databaseUrl") });
  await sql`drop schema if exists ${sql.id(FIXTURE_SCHEMA)} cascade`.execute(db);
  await sql`create schema ${sql.id(FIXTURE_SCHEMA)}`.execute(db);
  await sql`create table ${sql.id(FIXTURE_SCHEMA, "notes")} (id serial primary key, label text not null)`.execute(
    db,
  );
  await sql`grant usage on schema ${sql.id(FIXTURE_SCHEMA)} to authenticated`.execute(db);
  await sql`grant select, insert on all tables in schema ${sql.id(FIXTURE_SCHEMA)} to authenticated`.execute(
    db,
  );
  await sql`grant usage on all sequences in schema ${sql.id(FIXTURE_SCHEMA)} to authenticated`.execute(
    db,
  );
});

afterAll(async () => {
  await sql`drop schema if exists ${sql.id(FIXTURE_SCHEMA)} cascade`.execute(db);
  await db.destroy();
});

function aUser() {
  return { id: randomUUID(), email: "member@example.com" };
}

async function addNote(tx: Transaction | Database, label: string): Promise<void> {
  await sql`insert into ${sql.id(FIXTURE_SCHEMA, "notes")} (label) values (${label})`.execute(tx);
}

async function countNotes(label: string): Promise<number> {
  const { rows } = await sql<{ count: number }>`
    select count(*)::int as count from ${sql.id(FIXTURE_SCHEMA, "notes")} where label = ${label}
  `.execute(db);
  return rows[0]?.count ?? 0;
}

type Identity = { role: string; uid: string | null; email: string | null };

async function currentIdentity(tx: Transaction | Database): Promise<Identity> {
  const { rows } = await sql<Identity>`
    select current_user as role, auth.uid()::text as uid, auth.email() as email
  `.execute(tx);
  if (!rows[0]) throw new Error("no identity row");
  return rows[0];
}

describe("withUserTransaction", () => {
  it("rolls back all writes on error", async () => {
    const label = `rollback-${randomUUID()}`;

    await expect(
      withUserTransaction(
        aUser(),
        async (tx) => {
          await addNote(tx, label);
          await addNote(tx, label);
          throw new Error("something went wrong after two writes");
        },
        db,
      ),
    ).rejects.toThrow("something went wrong after two writes");

    expect(await countNotes(label)).toBe(0);
  });

  it("keeps all writes when nothing fails", async () => {
    const label = `commit-${randomUUID()}`;

    await withUserTransaction(
      aUser(),
      async (tx) => {
        await addNote(tx, label);
        await addNote(tx, label);
      },
      db,
    );

    expect(await countNotes(label)).toBe(2);
  });

  it("applies the user's identity only inside the transaction", async () => {
    // One connection only, so the query after the transaction is guaranteed
    // to reuse the very connection the transaction ran on.
    const singleConnection = createDb({ connectionString: inject("databaseUrl"), max: 1 });
    try {
      const user = aUser();
      const before = await currentIdentity(singleConnection);

      const inside = await withUserTransaction(user, currentIdentity, singleConnection);
      expect(inside).toEqual({ role: "authenticated", uid: user.id, email: user.email });

      const after = await currentIdentity(singleConnection);
      expect(after).toEqual(before);
      expect(after.role).not.toBe("authenticated");
      expect(after.uid).toBeNull();

      // Also clean after a transaction that failed part-way.
      await expect(
        withUserTransaction(
          aUser(),
          async () => {
            throw new Error("fail");
          },
          singleConnection,
        ),
      ).rejects.toThrow("fail");
      expect(await currentIdentity(singleConnection)).toEqual(before);
    } finally {
      await singleConnection.destroy();
    }
  });

  it("keeps two people's identities apart on a shared connection", async () => {
    const singleConnection = createDb({ connectionString: inject("databaseUrl"), max: 1 });
    try {
      const first = aUser();
      const second = { id: randomUUID(), email: null };
      expect((await withUserTransaction(first, currentIdentity, singleConnection)).uid).toBe(
        first.id,
      );
      expect(await withUserTransaction(second, currentIdentity, singleConnection)).toEqual({
        role: "authenticated",
        uid: second.id,
        email: null,
      });
    } finally {
      await singleConnection.destroy();
    }
  });

  it("refuses a user id that isn't a valid id, before touching the database", async () => {
    await expect(
      withUserTransaction({ id: "not-a-uuid" }, async () => "ran", db),
    ).rejects.toThrow();
  });
});

describe("withSystemTransaction", () => {
  it("runs as the service role, with no signed-in person", async () => {
    const identity = await withSystemTransaction(currentIdentity, db);
    expect(identity).toEqual({ role: "service_role", uid: null, email: null });
  });
});
