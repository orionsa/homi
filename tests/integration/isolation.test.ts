import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { restore, softDelete } from "@/lib/db/soft-delete";
import { withUserTransaction } from "@/lib/db/transaction";

import { Fixtures, requireSupabaseApi, signIn, type TestMember } from "./fixtures";

// Spec 001, T017 (AC-5.1): a member of house A gets nothing from house B.
//
// Through the app's database layer (Kysely, in a user transaction: the same
// database role and identity Supabase's REST API uses), every read, change,
// soft delete and restore of house B's rows finds nothing. Through Supabase's
// REST API, household data can't be reached at all with a member's own token,
// because the household schemas aren't exposed there (decision #34).

const fixtures = new Fixtures();
let memberA: TestMember;
let memberB: TestMember;
let table: string;
let noteOfB: string;

beforeAll(async () => {
  requireSupabaseApi();
  memberA = await fixtures.houseWithMember("Isolation A");
  memberB = await fixtures.houseWithMember("Isolation B");
  table = await fixtures.notesTable();
  noteOfB = await withUserTransaction(
    memberB.user,
    async (tx) =>
      (
        await sql<{ id: string }>`
          insert into ${sql.table(table)} (house_id, text) values (${memberB.houseId}, 'B''s note')
          returning id`.execute(tx)
      ).rows[0]!.id,
    fixtures.db,
  );
});

afterAll(() => fixtures.cleanUp());

describe("house isolation", () => {
  it("AC-5.1 house A cannot read or change house B (Kysely and REST): reads", async () => {
    await withUserTransaction(
      memberA.user,
      async (tx) => {
        const houses = await tx.selectFrom("identity.houses").select("id").execute();
        expect(houses.map((h) => h.id)).toEqual([memberA.houseId]);
        const members = await tx.selectFrom("identity.members").select("house_id").execute();
        expect(new Set(members.map((m) => m.house_id))).toEqual(new Set([memberA.houseId]));
        const notes = await sql`select * from ${sql.table(table)} where id = ${noteOfB}`.execute(
          tx,
        );
        expect(notes.rows).toEqual([]);
        const audit = await tx
          .selectFrom("platform.audit_log")
          .select("id")
          .where("house_id", "=", memberB.houseId)
          .execute();
        expect(audit).toEqual([]);
      },
      fixtures.db,
    );
  });

  it("AC-5.1 house A cannot read or change house B (Kysely and REST): changes, soft delete, restore", async () => {
    await withUserTransaction(
      memberA.user,
      async (tx) => {
        const updated =
          await sql`update ${sql.table(table)} set text = 'changed by A' where id = ${noteOfB}`.execute(
            tx,
          );
        expect(updated.numAffectedRows).toBe(0n);
        expect(await softDelete(tx, table as never, noteOfB)).toBe(false);
      },
      fixtures.db,
    );
    // Adding a row to house B is refused outright (which ends that transaction).
    await expect(
      withUserTransaction(
        memberA.user,
        (tx) =>
          sql`insert into ${sql.table(table)} (house_id, text) values (${memberB.houseId}, 'x')`.execute(
            tx,
          ),
        fixtures.db,
      ),
    ).rejects.toThrow(/row-level security/);
    // Restore: B deletes their note, A tries to bring it back.
    await withUserTransaction(
      memberB.user,
      (tx) => softDelete(tx, table as never, noteOfB),
      fixtures.db,
    );
    await withUserTransaction(
      memberA.user,
      async (tx) => expect(await restore(tx, table as never, noteOfB)).toBe(false),
      fixtures.db,
    );
    const [row] = (
      await sql<{ text: string; deleted: boolean }>`
        select text, deleted_at is not null as deleted from ${sql.table(table)} where id = ${noteOfB}`.execute(
        fixtures.db,
      )
    ).rows;
    expect(row).toEqual({ text: "B's note", deleted: true });
  });

  it("AC-5.1 house A cannot read or change house B (Kysely and REST): the REST API exposes no household data", async () => {
    const token = await signIn(memberA);
    const rest = (path: string, init: RequestInit = {}, schema = "identity") =>
      fetch(`${inject("supabaseUrl")}/rest/v1/${path}`, {
        ...init,
        headers: {
          apikey: inject("anonKey"),
          Authorization: `Bearer ${token}`,
          "Accept-Profile": schema,
          "Content-Profile": schema,
          "Content-Type": "application/json",
        },
      });
    for (const [schema, path] of [
      ["identity", `houses?id=eq.${memberB.houseId}`],
      ["identity", `members?house_id=eq.${memberB.houseId}`],
      ["identity", `houses?id=eq.${memberA.houseId}`],
      ["platform", "audit_log"],
      ["integration_household", "household_notes"],
    ] as const) {
      const read = await rest(path, {}, schema);
      expect(read.status, `GET ${schema}.${path}`).toBe(406);
      expect(((await read.json()) as { code: string }).code).toBe("PGRST106");
    }
    const update = await rest(`members?house_id=eq.${memberB.houseId}`, {
      method: "PATCH",
      body: JSON.stringify({ display_name: "changed by A" }),
    });
    expect(update.status).toBe(406);
    const [b] = (
      await sql<{
        name: string;
      }>`select display_name as name from identity.members where id = ${memberB.memberId}`.execute(
        fixtures.db,
      )
    ).rows;
    expect(b?.name).toBe("Isolation B adult");
  });
});

// Spec 002, T002 (AC-6.2): the new household tables are isolated too. An admin
// of house A sees none of house B's invite links or setup steps and can't add
// to them. (Spec 002's database tests check the same rules row by row.)
describe("house isolation: invites and setup steps (spec 002)", () => {
  let adminA: TestMember;

  beforeAll(async () => {
    adminA = await fixtures.memberWithLogin(memberA.houseId, "admin", "Isolation A admin");
    await sql`
      insert into identity.invites (house_id, token_hash)
      values (${memberB.houseId}, sha256(${`it-${memberB.houseId}`}::bytea))`.execute(fixtures.db);
    await sql`
      insert into identity.setup_steps (house_id, step) values (${memberB.houseId}, 'members')`.execute(
      fixtures.db,
    );
  });

  it("002 AC-6.2 a member of house A can't read house B's invites or setup steps", async () => {
    await withUserTransaction(
      adminA.user,
      async (tx) => {
        const invites = await tx
          .selectFrom("identity.invites")
          .select("id")
          .where("house_id", "=", memberB.houseId)
          .execute();
        expect(invites).toEqual([]);
        const steps = await tx
          .selectFrom("identity.setup_steps")
          .select("id")
          .where("house_id", "=", memberB.houseId)
          .execute();
        expect(steps).toEqual([]);
      },
      fixtures.db,
    );
  });

  it("002 AC-6.2 a member of house A can't add invites or setup steps to house B", async () => {
    await expect(
      withUserTransaction(
        adminA.user,
        (tx) =>
          sql`insert into identity.invites (house_id, token_hash)
              values (${memberB.houseId}, sha256('it-intruder'::bytea))`.execute(tx),
        fixtures.db,
      ),
    ).rejects.toThrow(/row-level security/);
    await expect(
      withUserTransaction(
        adminA.user,
        (tx) =>
          sql`insert into identity.setup_steps (house_id, step) values (${memberB.houseId}, 'members')`.execute(
            tx,
          ),
        fixtures.db,
      ),
    ).rejects.toThrow(/row-level security/);
  });
});
