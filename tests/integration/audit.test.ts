import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { restore, softDelete } from "@/lib/db/soft-delete";
import { withUserTransaction } from "@/lib/db/transaction";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 001, T017 (AC-5.3): every change to household data leaves an audit
// entry saying what happened, to which row, by whom and when, with the values
// before and after. Members can read their own house's entries.

const fixtures = new Fixtures();
let member: TestMember;
let otherHouse: TestMember;
let table: string;

beforeAll(async () => {
  requireSupabaseApi();
  member = await fixtures.houseWithMember("Audit");
  otherHouse = await fixtures.houseWithMember("Audit other");
  table = await fixtures.notesTable();
});

afterAll(() => fixtures.cleanUp());

describe("audit trail", () => {
  it("AC-5.3 audit trail for each action", async () => {
    const started = new Date(Date.now() - 1000);
    const noteId = await withUserTransaction(
      member.user,
      async (tx) => {
        const { rows } = await sql<{ id: string }>`
          insert into ${sql.table(table)} (house_id, text) values (${member.houseId}, 'Milk')
          returning id`.execute(tx);
        const id = rows[0]!.id;
        await sql`update ${sql.table(table)} set text = 'Oat milk' where id = ${id}`.execute(tx);
        await softDelete(tx, table as never, id);
        await restore(tx, table as never, id);
        return id;
      },
      fixtures.db,
    );

    const entries = await withUserTransaction(
      member.user,
      (tx) =>
        tx
          .selectFrom("platform.audit_log")
          .select(["action", "table_name", "house_id", "actor_member_id", "before", "after", "at"])
          .where("row_id", "=", noteId)
          .orderBy("id")
          .execute(),
      fixtures.db,
    );

    expect(entries.map((e) => e.action)).toEqual(["insert", "update", "soft_delete", "restore"]);
    for (const entry of entries) {
      expect(entry.table_name).toBe(table);
      expect(entry.house_id).toBe(member.houseId);
      expect(entry.actor_member_id).toBe(member.memberId);
      expect(entry.at.getTime()).toBeGreaterThanOrEqual(started.getTime());
    }
    const [insert, update, softDeleted, restored] = entries;
    expect(insert?.before).toBeNull();
    expect(insert?.after).toMatchObject({ text: "Milk", house_id: member.houseId });
    expect(update?.before).toEqual({ text: "Milk" });
    expect(update?.after).toEqual({ text: "Oat milk" });
    expect(softDeleted?.before).toMatchObject({ deleted_at: null, deleted_by: null });
    expect(softDeleted?.after).toMatchObject({ deleted_by: member.memberId });
    expect(restored?.after).toMatchObject({ deleted_at: null, deleted_by: null });

    // Another house can't see these entries.
    const seenByOther = await withUserTransaction(
      otherHouse.user,
      (tx) =>
        tx.selectFrom("platform.audit_log").select("id").where("row_id", "=", noteId).execute(),
      fixtures.db,
    );
    expect(seenByOther).toEqual([]);
  });
});
