import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { notDeleted, restore, softDelete } from "@/lib/db/soft-delete";
import { withUserTransaction } from "@/lib/db/transaction";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 001, T017 (AC-5.2): soft delete hides a row from normal reads but keeps
// it; restore brings it back intact. Uses the shared helpers in
// src/lib/db/soft-delete.ts, as module code will.

const fixtures = new Fixtures();
let member: TestMember;
let table: string;

beforeAll(async () => {
  requireSupabaseApi();
  member = await fixtures.houseWithMember("Soft delete");
  table = await fixtures.notesTable();
});

afterAll(() => fixtures.cleanUp());

describe("soft delete", () => {
  it("AC-5.2 soft delete and restore", async () => {
    await withUserTransaction(
      member.user,
      async (tx) => {
        const { rows } = await sql<{ id: string; created_at: Date }>`
          insert into ${sql.table(table)} (house_id, text) values (${member.houseId}, 'Pay the electricity bill')
          returning id, created_at`.execute(tx);
        const note = rows[0]!;
        const visible = async () =>
          (
            await sql<{ id: string }>`
              select id from ${sql.table(table)} where id = ${note.id} and ${notDeleted()}`.execute(
              tx,
            )
          ).rows.length === 1;

        expect(await softDelete(tx, table as never, note.id)).toBe(true);
        expect(await visible()).toBe(false);
        // Kept, and marked with who deleted it.
        const [kept] = (
          await sql<{ text: string; deleted_by: string }>`
            select text, deleted_by from ${sql.table(table)} where id = ${note.id}`.execute(tx)
        ).rows;
        expect(kept).toEqual({ text: "Pay the electricity bill", deleted_by: member.memberId });
        // Deleting again changes nothing.
        expect(await softDelete(tx, table as never, note.id)).toBe(false);

        expect(await restore(tx, table as never, note.id)).toBe(true);
        expect(await visible()).toBe(true);
        const [back] = (
          await sql<{
            text: string;
            created_at: Date;
            created_by: string;
            deleted_by: string | null;
          }>`
            select text, created_at, created_by, deleted_by from ${sql.table(table)} where id = ${note.id}`.execute(
            tx,
          )
        ).rows;
        expect(back).toEqual({
          text: "Pay the electricity bill",
          created_at: note.created_at,
          created_by: member.memberId,
          deleted_by: null,
        });
        expect(await restore(tx, table as never, note.id)).toBe(false);
      },
      fixtures.db,
    );
  });

  it("AC-5.2 a row can't be physically deleted", async () => {
    await expect(
      withUserTransaction(
        member.user,
        async (tx) => {
          await sql`insert into ${sql.table(table)} (house_id, text) values (${member.houseId}, 'x')`.execute(
            tx,
          );
          await sql`delete from ${sql.table(table)} where house_id = ${member.houseId}`.execute(tx);
        },
        fixtures.db,
      ),
    ).rejects.toThrow(/permission denied|never deleted/);
  });
});
