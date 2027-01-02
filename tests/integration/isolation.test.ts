import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { restore, softDelete } from "@/lib/db/soft-delete";
import { withUserTransaction, type Transaction } from "@/lib/db/transaction";

import {
  DOCUMENTS_TABLES,
  FINANCE_TABLES,
  Fixtures,
  ASSISTANT_TABLES,
  GOOGLE_TABLES,
  NOTIFICATIONS_TABLES,
  requireSupabaseApi,
  SHOPPING_TABLES,
  signIn,
  TASKS_TABLES,
  type DocumentsTable,
  type FinanceRow,
  type FinanceTable,
  type AssistantTable,
  type GoogleTable,
  type NotificationsTable,
  type ShoppingTable,
  type TasksTable,
  type TestMember,
} from "./fixtures";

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

// Spec 003, T002 (AC-9.1, AC-9.2): every finance table is isolated. A member
// of house A finds none of house B's money rows, changes none, and can't add
// any; newcomers and removed members see no money at all. (Spec 003's
// database tests check the composite keys and the rules row by row.)
describe("house isolation: money (spec 003)", () => {
  let rowsOfB: Record<FinanceTable, FinanceRow>;
  let removedFromB: TestMember;

  beforeAll(async () => {
    rowsOfB = await fixtures.financeRowsIn(memberB.houseId, memberB.memberId);
    removedFromB = await fixtures.removedMemberWithLogin(memberB.houseId, "Isolation B removed");
  });

  it("003 AC-9.1 a member of House A can't read or change House B's money: reads", async () => {
    await withUserTransaction(
      memberA.user,
      async (tx) => {
        for (const table of FINANCE_TABLES) {
          const found = await sql`
            select id from ${sql.table(table)}
            where house_id = ${memberB.houseId} or id = ${rowsOfB[table].id}`.execute(tx);
          expect(found.rows, table).toEqual([]);
        }
      },
      fixtures.db,
    );
  });

  it("003 AC-9.1 a member of House A can't read or change House B's money: changes and soft deletes", async () => {
    await withUserTransaction(
      memberA.user,
      async (tx) => {
        for (const table of FINANCE_TABLES) {
          const updated = await sql`
            update ${sql.table(table)} set updated_at = now() where id = ${rowsOfB[table].id}`.execute(
            tx,
          );
          expect(updated.numAffectedRows, table).toBe(0n);
          expect(await softDelete(tx, table, rowsOfB[table].id), table).toBe(false);
        }
      },
      fixtures.db,
    );
    // B's rows are untouched.
    for (const table of FINANCE_TABLES) {
      const [row] = (
        await sql<{ deleted: boolean }>`
          select deleted_at is not null as deleted from ${sql.table(table)}
          where id = ${rowsOfB[table].id}`.execute(fixtures.db)
      ).rows;
      expect(row, table).toEqual({ deleted: false });
    }
  });

  it("003 AC-9.1 a member of House A can't read or change House B's money: adding", async () => {
    for (const table of FINANCE_TABLES) {
      await expect(
        withUserTransaction(
          memberA.user,
          (tx) =>
            tx
              .insertInto(table)
              .values(rowsOfB[table].values as never)
              .execute(),
          fixtures.db,
        ),
        table,
      ).rejects.toThrow(/row-level security/);
    }
  });

  it("003 AC-9.2 a newcomer and a removed member see no money", async () => {
    const newcomer = await fixtures.loginWithoutHouse();
    for (const user of [newcomer, removedFromB.user]) {
      await withUserTransaction(
        user,
        async (tx) => {
          for (const table of FINANCE_TABLES) {
            const found = await sql`select id from ${sql.table(table)}`.execute(tx);
            expect(found.rows, table).toEqual([]);
            const updated = await sql`
              update ${sql.table(table)} set updated_at = now() where id = ${rowsOfB[table].id}`.execute(
              tx,
            );
            expect(updated.numAffectedRows, table).toBe(0n);
            expect(await softDelete(tx, table, rowsOfB[table].id), table).toBe(false);
          }
        },
        fixtures.db,
      );
      await expect(
        withUserTransaction(
          user,
          (tx) =>
            tx
              .insertInto("finance.tags")
              .values({ house_id: memberB.houseId, name: "Back door" })
              .execute(),
          fixtures.db,
        ),
      ).rejects.toThrow(/row-level security/);
    }
  });

  // Spec 009, T001: the two budget tables, named on their own (they are also
  // in FINANCE_TABLES, so the tests above cover them too).
  it("009 AC-8.1 a member of House A can't read or change House B's budgets or alerts sent", async () => {
    const budgetTables = ["finance.budgets", "finance.budget_alerts_sent"] as const;
    await withUserTransaction(
      memberA.user,
      async (tx) => {
        for (const table of budgetTables) {
          const found = await sql`
            select id from ${sql.table(table)}
            where house_id = ${memberB.houseId} or id = ${rowsOfB[table].id}`.execute(tx);
          expect(found.rows, table).toEqual([]);
          const updated = await sql`
            update ${sql.table(table)} set updated_at = now() where id = ${rowsOfB[table].id}`.execute(
            tx,
          );
          expect(updated.numAffectedRows, table).toBe(0n);
          expect(await softDelete(tx, table, rowsOfB[table].id), table).toBe(false);
        }
      },
      fixtures.db,
    );
    for (const table of budgetTables) {
      await expect(
        withUserTransaction(
          memberA.user,
          (tx) =>
            tx
              .insertInto(table)
              .values(rowsOfB[table].values as never)
              .execute(),
          fixtures.db,
        ),
        table,
      ).rejects.toThrow(/row-level security/);
      const [row] = (
        await sql<{ deleted: boolean }>`
          select deleted_at is not null as deleted from ${sql.table(table)}
          where id = ${rowsOfB[table].id}`.execute(fixtures.db)
      ).rows;
      expect(row, table).toEqual({ deleted: false });
    }
  });

  it("003 AC-9.1 the REST API exposes no money", async () => {
    const token = await signIn(memberB);
    const read = await fetch(`${inject("supabaseUrl")}/rest/v1/expenses`, {
      headers: {
        apikey: inject("anonKey"),
        Authorization: `Bearer ${token}`,
        "Accept-Profile": "finance",
      },
    });
    expect(read.status).toBe(406);
    expect(((await read.json()) as { code: string }).code).toBe("PGRST106");
  });
});

// Spec 005, T002 (AC-8.1): every shopping table is isolated. A member of
// house A finds none of house B's lists, items or trips, changes none, and
// can't add any; newcomers and removed members see no shopping at all.
// (Spec 005's database tests check the composite keys and the rules row by
// row; T003 checks live updates, AC-8.2.)
describe("house isolation: shopping (spec 005)", () => {
  let rowsOfB: Record<ShoppingTable, FinanceRow>;
  let removedFromB: TestMember;

  beforeAll(async () => {
    rowsOfB = await fixtures.shoppingRowsIn(memberB.houseId);
    removedFromB = await fixtures.removedMemberWithLogin(memberB.houseId, "Shopping B removed");
  });

  it("005 AC-8.1 a member of House A can't read or change House B's shopping: reads", async () => {
    await withUserTransaction(
      memberA.user,
      async (tx) => {
        for (const table of SHOPPING_TABLES) {
          const found = await sql`
            select id from ${sql.table(table)}
            where house_id = ${memberB.houseId} or id = ${rowsOfB[table].id}`.execute(tx);
          expect(found.rows, table).toEqual([]);
        }
      },
      fixtures.db,
    );
  });

  it("005 AC-8.1 a member of House A can't read or change House B's shopping: changes and soft deletes", async () => {
    await withUserTransaction(
      memberA.user,
      async (tx) => {
        for (const table of SHOPPING_TABLES) {
          const updated = await sql`
            update ${sql.table(table)} set updated_at = now() where id = ${rowsOfB[table].id}`.execute(
            tx,
          );
          expect(updated.numAffectedRows, table).toBe(0n);
          expect(await softDelete(tx, table, rowsOfB[table].id), table).toBe(false);
        }
      },
      fixtures.db,
    );
    for (const table of SHOPPING_TABLES) {
      const [row] = (
        await sql<{ deleted: boolean }>`
          select deleted_at is not null as deleted from ${sql.table(table)}
          where id = ${rowsOfB[table].id}`.execute(fixtures.db)
      ).rows;
      expect(row, table).toEqual({ deleted: false });
    }
  });

  it("005 AC-8.1 a member of House A can't read or change House B's shopping: adding", async () => {
    for (const table of SHOPPING_TABLES) {
      await expect(
        withUserTransaction(
          memberA.user,
          (tx) =>
            tx
              .insertInto(table)
              .values(rowsOfB[table].values as never)
              .execute(),
          fixtures.db,
        ),
        table,
      ).rejects.toThrow(/row-level security/);
    }
  });

  it("005 AC-8.1 a newcomer and a removed member see no shopping", async () => {
    const newcomer = await fixtures.loginWithoutHouse();
    for (const user of [newcomer, removedFromB.user]) {
      await withUserTransaction(
        user,
        async (tx) => {
          for (const table of SHOPPING_TABLES) {
            const found = await sql`select id from ${sql.table(table)}`.execute(tx);
            expect(found.rows, table).toEqual([]);
            const updated = await sql`
              update ${sql.table(table)} set updated_at = now() where id = ${rowsOfB[table].id}`.execute(
              tx,
            );
            expect(updated.numAffectedRows, table).toBe(0n);
            expect(await softDelete(tx, table, rowsOfB[table].id), table).toBe(false);
          }
        },
        fixtures.db,
      );
      await expect(
        withUserTransaction(
          user,
          (tx) =>
            tx
              .insertInto("shopping.lists")
              .values({ house_id: memberB.houseId, kind: "quick" })
              .execute(),
          fixtures.db,
        ),
      ).rejects.toThrow(/row-level security/);
    }
  });

  it("005 AC-8.1 the REST API exposes no shopping", async () => {
    const token = await signIn(memberB);
    const read = await fetch(`${inject("supabaseUrl")}/rest/v1/lists`, {
      headers: {
        apikey: inject("anonKey"),
        Authorization: `Bearer ${token}`,
        "Accept-Profile": "shopping",
      },
    });
    expect(read.status).toBe(406);
    expect(((await read.json()) as { code: string }).code).toBe("PGRST106");
  });
});

// Spec 007, T001 (AC-10.1): every tasks table is isolated. A member of house A
// finds none of house B's tasks, events, series or comments, changes none,
// and can't add any; newcomers and removed members see none at all. (Spec
// 007's database tests check the composite keys and the rules row by row.)
describe("house isolation: tasks (spec 007)", () => {
  let rowsOfB: Record<TasksTable, FinanceRow>;
  let removedFromB: TestMember;

  beforeAll(async () => {
    rowsOfB = await fixtures.tasksRowsIn(memberB.houseId, memberB.memberId);
    removedFromB = await fixtures.removedMemberWithLogin(memberB.houseId, "Tasks B removed");
  });

  it("007 AC-10.1 a member of House A can't read or change House B's tasks rows: reads", async () => {
    await withUserTransaction(
      memberA.user,
      async (tx) => {
        for (const table of TASKS_TABLES) {
          const found = await sql`
            select id from ${sql.table(table)}
            where house_id = ${memberB.houseId} or id = ${rowsOfB[table].id}`.execute(tx);
          expect(found.rows, table).toEqual([]);
        }
      },
      fixtures.db,
    );
  });

  it("007 AC-10.1 a member of House A can't read or change House B's tasks rows: changes and soft deletes", async () => {
    await withUserTransaction(
      memberA.user,
      async (tx) => {
        for (const table of TASKS_TABLES) {
          const updated = await sql`
            update ${sql.table(table)} set updated_at = now() where id = ${rowsOfB[table].id}`.execute(
            tx,
          );
          expect(updated.numAffectedRows, table).toBe(0n);
          expect(await softDelete(tx, table, rowsOfB[table].id), table).toBe(false);
        }
      },
      fixtures.db,
    );
    for (const table of TASKS_TABLES) {
      const [row] = (
        await sql<{ deleted: boolean }>`
          select deleted_at is not null as deleted from ${sql.table(table)}
          where id = ${rowsOfB[table].id}`.execute(fixtures.db)
      ).rows;
      expect(row, table).toEqual({ deleted: false });
    }
  });

  it("007 AC-10.1 a member of House A can't read or change House B's tasks rows: adding", async () => {
    for (const table of TASKS_TABLES) {
      await expect(
        withUserTransaction(
          memberA.user,
          (tx) =>
            tx
              .insertInto(table)
              .values(rowsOfB[table].values as never)
              .execute(),
          fixtures.db,
        ),
        table,
      ).rejects.toThrow(/row-level security/);
    }
  });

  it("007 AC-10.1 a newcomer and a removed member see no tasks rows", async () => {
    const newcomer = await fixtures.loginWithoutHouse();
    for (const user of [newcomer, removedFromB.user]) {
      await withUserTransaction(
        user,
        async (tx) => {
          for (const table of TASKS_TABLES) {
            const found = await sql`select id from ${sql.table(table)}`.execute(tx);
            expect(found.rows, table).toEqual([]);
            const updated = await sql`
              update ${sql.table(table)} set updated_at = now() where id = ${rowsOfB[table].id}`.execute(
              tx,
            );
            expect(updated.numAffectedRows, table).toBe(0n);
            expect(await softDelete(tx, table, rowsOfB[table].id), table).toBe(false);
          }
        },
        fixtures.db,
      );
      await expect(
        withUserTransaction(
          user,
          (tx) =>
            tx
              .insertInto("tasks.tasks")
              .values({ house_id: memberB.houseId, type: "todo", title: "Mine" })
              .execute(),
          fixtures.db,
        ),
      ).rejects.toThrow(/row-level security/);
    }
  });

  it("007 AC-10.1 the REST API exposes no tasks", async () => {
    const token = await signIn(memberB);
    const read = await fetch(`${inject("supabaseUrl")}/rest/v1/tasks`, {
      headers: {
        apikey: inject("anonKey"),
        Authorization: `Bearer ${token}`,
        "Accept-Profile": "tasks",
      },
    });
    expect(read.status).toBe(406);
    expect(((await read.json()) as { code: string }).code).toBe("PGRST106");
  });
});

// Spec 008, T001 (AC-7.1): every notifications table is isolated. A member of
// house A finds none of house B's devices, notifications or settings, changes
// none, and can't add any; newcomers and removed members see none at all.
// (Spec 008's database tests check the per-person rule inside one house and
// the composite keys row by row.)
describe("house isolation: notifications (spec 008)", () => {
  let rowsOfB: Record<NotificationsTable, FinanceRow>;
  let removedFromB: TestMember;

  beforeAll(async () => {
    rowsOfB = await fixtures.notificationsRowsIn(memberB.houseId, memberB.memberId);
    removedFromB = await fixtures.removedMemberWithLogin(
      memberB.houseId,
      "Notifications B removed",
    );
  });

  it("008 AC-7.1 a member of House A can't read or change House B's notifications rows: reads", async () => {
    await withUserTransaction(
      memberA.user,
      async (tx) => {
        for (const table of NOTIFICATIONS_TABLES) {
          const found = await sql`
            select id from ${sql.table(table)}
            where house_id = ${memberB.houseId} or id = ${rowsOfB[table].id}`.execute(tx);
          expect(found.rows, table).toEqual([]);
        }
      },
      fixtures.db,
    );
  });

  it("008 AC-7.1 a member of House A can't read or change House B's notifications rows: changes and soft deletes", async () => {
    await withUserTransaction(
      memberA.user,
      async (tx) => {
        for (const table of NOTIFICATIONS_TABLES) {
          const updated = await sql`
            update ${sql.table(table)} set updated_at = now() where id = ${rowsOfB[table].id}`.execute(
            tx,
          );
          expect(updated.numAffectedRows, table).toBe(0n);
          expect(await softDelete(tx, table, rowsOfB[table].id), table).toBe(false);
        }
      },
      fixtures.db,
    );
    for (const table of NOTIFICATIONS_TABLES) {
      const [row] = (
        await sql<{ deleted: boolean }>`
          select deleted_at is not null as deleted from ${sql.table(table)}
          where id = ${rowsOfB[table].id}`.execute(fixtures.db)
      ).rows;
      expect(row, table).toEqual({ deleted: false });
    }
  });

  it("008 AC-7.1 a member of House A can't read or change House B's notifications rows: adding", async () => {
    for (const table of NOTIFICATIONS_TABLES) {
      await expect(
        withUserTransaction(
          memberA.user,
          (tx) =>
            tx
              .insertInto(table)
              .values(rowsOfB[table].values as never)
              .execute(),
          fixtures.db,
        ),
        table,
      ).rejects.toThrow(/row-level security/);
    }
  });

  it("008 AC-7.1 a newcomer and a removed member see no notifications rows", async () => {
    const newcomer = await fixtures.loginWithoutHouse();
    for (const user of [newcomer, removedFromB.user]) {
      await withUserTransaction(
        user,
        async (tx) => {
          for (const table of NOTIFICATIONS_TABLES) {
            const found = await sql`select id from ${sql.table(table)}`.execute(tx);
            expect(found.rows, table).toEqual([]);
            const updated = await sql`
              update ${sql.table(table)} set updated_at = now() where id = ${rowsOfB[table].id}`.execute(
              tx,
            );
            expect(updated.numAffectedRows, table).toBe(0n);
            expect(await softDelete(tx, table, rowsOfB[table].id), table).toBe(false);
          }
        },
        fixtures.db,
      );
    }
  });

  it("008 AC-7.1 the REST API exposes no notifications", async () => {
    const token = await signIn(memberB);
    const read = await fetch(`${inject("supabaseUrl")}/rest/v1/queue`, {
      headers: {
        apikey: inject("anonKey"),
        Authorization: `Bearer ${token}`,
        "Accept-Profile": "notifications",
      },
    });
    expect(read.status).toBe(406);
    expect(((await read.json()) as { code: string }).code).toBe("PGRST106");
  });
});

// Spec 010, T001 (AC-8.1): both documents tables are isolated. A member of
// house A finds none of house B's documents or snoozes, changes none, soft
// deletes none, and can't add any. (Spec 010's database tests check the
// per-person rule for snoozes inside one house, and the composite keys.)
describe("house isolation: documents (spec 010)", () => {
  let rowsOfB: Record<DocumentsTable, FinanceRow>;

  beforeAll(async () => {
    rowsOfB = await fixtures.documentsRowsIn(memberB.houseId, memberB.memberId);
  });

  it("010 AC-8.1 a member of House A can't read or change House B's documents or snoozes", async () => {
    await withUserTransaction(
      memberA.user,
      async (tx) => {
        for (const table of DOCUMENTS_TABLES) {
          const found = await sql`
            select id from ${sql.table(table)}
            where house_id = ${memberB.houseId} or id = ${rowsOfB[table].id}`.execute(tx);
          expect(found.rows, table).toEqual([]);
          const updated = await sql`
            update ${sql.table(table)} set updated_at = now() where id = ${rowsOfB[table].id}`.execute(
            tx,
          );
          expect(updated.numAffectedRows, table).toBe(0n);
          expect(await softDelete(tx, table, rowsOfB[table].id), table).toBe(false);
        }
      },
      fixtures.db,
    );
    for (const table of DOCUMENTS_TABLES) {
      await expect(
        withUserTransaction(
          memberA.user,
          (tx) =>
            tx
              .insertInto(table)
              .values(rowsOfB[table].values as never)
              .execute(),
          fixtures.db,
        ),
        table,
      ).rejects.toThrow(/row-level security/);
      const [row] = (
        await sql<{ deleted: boolean }>`
          select deleted_at is not null as deleted from ${sql.table(table)}
          where id = ${rowsOfB[table].id}`.execute(fixtures.db)
      ).rows;
      expect(row, table).toEqual({ deleted: false });
    }
  });

  it("010 AC-8.1 the REST API exposes no documents", async () => {
    const token = await signIn(memberB);
    const read = await fetch(`${inject("supabaseUrl")}/rest/v1/documents`, {
      headers: {
        apikey: inject("anonKey"),
        Authorization: `Bearer ${token}`,
        "Accept-Profile": "documents",
      },
    });
    expect(read.status).toBe(406);
    expect(((await read.json()) as { code: string }).code).toBe("PGRST106");
  });
});

// Spec 011, T001 (AC-6.1): every table of the export is isolated. A member of house A
// finds none of house B's connections, spreadsheets or runs, changes none,
// soft deletes none, and can't add any. The token table refuses everyone,
// whatever the row. (Spec 011's database tests check the per-person rule
// inside one house, and the composite keys.)
describe("house isolation: google (spec 011)", () => {
  let rowsOfB: Record<GoogleTable, FinanceRow>;
  let removedFromB: TestMember;
  const readable = GOOGLE_TABLES.filter(
    (table) => table !== "google.drive_tokens" && !table.startsWith("google.calendar_"),
  );

  beforeAll(async () => {
    rowsOfB = await fixtures.googleRowsIn(memberB.houseId, memberB.memberId);
    removedFromB = await fixtures.removedMemberWithLogin(memberB.houseId, "Google B removed");
  });

  it("011 AC-6.1 a member of House A can't read or change House B's connections, spreadsheets or runs", async () => {
    await withUserTransaction(
      memberA.user,
      async (tx) => {
        for (const table of readable) {
          const found = await sql`
            select id from ${sql.table(table)}
            where house_id = ${memberB.houseId} or id = ${rowsOfB[table].id}`.execute(tx);
          expect(found.rows, table).toEqual([]);
          const updated = await sql`
            update ${sql.table(table)} set updated_at = now() where id = ${rowsOfB[table].id}`.execute(
            tx,
          );
          expect(updated.numAffectedRows, table).toBe(0n);
          expect(await softDelete(tx, table, rowsOfB[table].id), table).toBe(false);
        }
      },
      fixtures.db,
    );
    for (const table of readable) {
      await expect(
        withUserTransaction(
          memberA.user,
          (tx) =>
            tx
              .insertInto(table)
              .values(rowsOfB[table].values as never)
              .execute(),
          fixtures.db,
        ),
        table,
      ).rejects.toThrow(/row-level security/);
      const [row] = (
        await sql<{ deleted: boolean }>`
          select deleted_at is not null as deleted from ${sql.table(table)}
          where id = ${rowsOfB[table].id}`.execute(fixtures.db)
      ).rows;
      expect(row, table).toEqual({ deleted: false });
    }
  });

  it("011 AC-6.1 a newcomer and a removed member see no google rows", async () => {
    const newcomer = await fixtures.loginWithoutHouse();
    for (const user of [newcomer, removedFromB.user]) {
      await withUserTransaction(
        user,
        async (tx) => {
          for (const table of readable) {
            const found = await sql`select id from ${sql.table(table)}`.execute(tx);
            expect(found.rows, table).toEqual([]);
          }
        },
        fixtures.db,
      );
    }
  });

  it("011 AC-6.6 no signed-in person can read or write the token table, its own member included", async () => {
    for (const user of [memberA.user, memberB.user]) {
      await expect(
        withUserTransaction(
          user,
          (tx) => tx.selectFrom("google.drive_tokens").select("id").execute(),
          fixtures.db,
        ),
      ).rejects.toThrow(/permission denied/);
      await expect(
        withUserTransaction(
          user,
          (tx) =>
            tx
              .updateTable("google.drive_tokens")
              .set({ secret: null, cleared_at: new Date() })
              .execute(),
          fixtures.db,
        ),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it("011 AC-6.1 the REST API exposes no google rows", async () => {
    const token = await signIn(memberB);
    const read = await fetch(`${inject("supabaseUrl")}/rest/v1/spreadsheets`, {
      headers: {
        apikey: inject("anonKey"),
        Authorization: `Bearer ${token}`,
        "Accept-Profile": "google",
      },
    });
    expect(read.status).toBe(406);
    expect(((await read.json()) as { code: string }).code).toBe("PGRST106");
  });
});

// Spec 013, T001 (AC-6.6): the calendar's tables. Nobody signed in writes them
// directly, so every try is refused, whatever the row; and a member of house A
// finds none of house B's connections or entries.
describe("house isolation: google calendar (spec 013)", () => {
  let rowsOfB: Record<GoogleTable, FinanceRow>;
  let removedFromB: TestMember;
  const calendarTables = [
    "google.calendar_connections",
    "google.calendar_tokens",
    "google.calendar_entries",
  ] as const;
  const readable = ["google.calendar_connections", "google.calendar_entries"] as const;

  beforeAll(async () => {
    // Another adult of house B: its first one's rows are the export's tests'.
    const other = await fixtures.memberWithLogin(memberB.houseId, "adult", "Calendar B");
    rowsOfB = await fixtures.googleRowsIn(memberB.houseId, other.memberId);
    removedFromB = await fixtures.removedMemberWithLogin(memberB.houseId, "Calendar B removed");
  });

  it("013 AC-6.6 a member of House A can't read or change House B's calendar connections or entries", async () => {
    await withUserTransaction(
      memberA.user,
      async (tx) => {
        for (const table of readable) {
          const found = await sql`
            select id from ${sql.table(table)}
            where house_id = ${memberB.houseId} or id = ${rowsOfB[table].id}`.execute(tx);
          expect(found.rows, table).toEqual([]);
        }
      },
      fixtures.db,
    );
    for (const table of calendarTables) {
      const attempts: ((tx: Transaction) => Promise<unknown>)[] = [
        (tx: Transaction) =>
          sql`update ${sql.table(table)} set deleted_at = now() where id = ${rowsOfB[table].id}`.execute(
            tx,
          ),
        (tx: Transaction) =>
          tx
            .insertInto(table)
            .values(rowsOfB[table].values as never)
            .execute(),
      ];
      for (const attempt of attempts) {
        await expect(
          withUserTransaction(memberA.user, attempt, fixtures.db),
          table,
        ).rejects.toThrow(/permission denied/);
      }
      const [row] = (
        await sql<{ deleted: boolean }>`
          select deleted_at is not null as deleted from ${sql.table(table)}
          where id = ${rowsOfB[table].id}`.execute(fixtures.db)
      ).rows;
      expect(row, table).toEqual({ deleted: false });
    }
  });

  it("013 AC-6.6 a newcomer, a removed member and the house's other adult see no calendar rows", async () => {
    const newcomer = await fixtures.loginWithoutHouse();
    for (const user of [newcomer, removedFromB.user, memberA.user]) {
      await withUserTransaction(
        user,
        async (tx) => {
          for (const table of readable) {
            const found = await sql`select id from ${sql.table(table)}`.execute(tx);
            expect(found.rows, table).toEqual([]);
          }
        },
        fixtures.db,
      );
    }
    // House B's first adult sees only their own, never the other adult's.
    await withUserTransaction(
      memberB.user,
      async (tx) => {
        for (const table of readable) {
          const found = await sql<{ id: string }>`select id from ${sql.table(table)}`.execute(tx);
          expect(
            found.rows.map((row) => row.id),
            table,
          ).not.toContain(rowsOfB[table].id);
        }
      },
      fixtures.db,
    );
  });

  it("013 AC-6.7 no signed-in person can read the calendar's token table", async () => {
    for (const user of [memberA.user, memberB.user]) {
      await expect(
        withUserTransaction(
          user,
          (tx) => tx.selectFrom("google.calendar_tokens").select("id").execute(),
          fixtures.db,
        ),
      ).rejects.toThrow(/permission denied/);
    }
  });
});

// Spec 016, T003 (AC-5.1): the assistant's tables. Whether the house uses it is
// readable to its adults; everything else only to the person it's about. Links
// are written only by the database's own functions.
describe("house isolation: assistant (spec 016)", () => {
  let rowsOfB: Record<AssistantTable, FinanceRow>;
  let removedFromB: TestMember;
  let otherInB: TestMember;

  beforeAll(async () => {
    otherInB = await fixtures.memberWithLogin(memberB.houseId, "admin", "Assistant B");
    rowsOfB = await fixtures.assistantRowsIn(memberB.houseId, otherInB.memberId);
    removedFromB = await fixtures.removedMemberWithLogin(memberB.houseId, "Assistant B removed");
  });

  it("016 AC-5.1 a member of House A can't read, change or add to House B's assistant rows", async () => {
    await withUserTransaction(
      memberA.user,
      async (tx) => {
        for (const table of ASSISTANT_TABLES) {
          const found = await sql`
            select id from ${sql.table(table)}
            where house_id = ${memberB.houseId} or id = ${rowsOfB[table].id}`.execute(tx);
          expect(found.rows, table).toEqual([]);
          if (table === "assistant.telegram_links") continue;
          const updated = await sql`
            update ${sql.table(table)} set deleted_at = now() where id = ${rowsOfB[table].id}`.execute(
            tx,
          );
          expect(updated.numAffectedRows, table).toBe(0n);
        }
      },
      fixtures.db,
    );
    for (const table of ASSISTANT_TABLES) {
      await expect(
        withUserTransaction(
          memberA.user,
          (tx) =>
            tx
              .insertInto(table)
              .values(rowsOfB[table].values as never)
              .execute(),
          fixtures.db,
        ),
        table,
      ).rejects.toThrow(/row-level security|permission denied/);
    }
  });

  it("016 AC-5.7 the house's other adults, a newcomer and a removed member see nobody's messages", async () => {
    const newcomer = await fixtures.loginWithoutHouse();
    for (const user of [memberB.user, newcomer, removedFromB.user]) {
      await withUserTransaction(
        user,
        async (tx) => {
          for (const table of ASSISTANT_TABLES) {
            if (table === "assistant.house_settings" && user === memberB.user) continue;
            const found = await sql`select id from ${sql.table(table)}`.execute(tx);
            expect(found.rows, table).toEqual([]);
          }
          const entries = await sql`
            select id from platform.audit_log
            where table_name like 'assistant.%' and table_name <> 'assistant.house_settings'`.execute(
            tx,
          );
          expect(entries.rows).toEqual([]);
        },
        fixtures.db,
      );
    }
  });

  it("016 AC-5.1 the REST API exposes no assistant rows", async () => {
    const token = await signIn(memberB);
    const read = await fetch(`${inject("supabaseUrl")}/rest/v1/messages`, {
      headers: {
        apikey: inject("anonKey"),
        Authorization: `Bearer ${token}`,
        "Accept-Profile": "assistant",
      },
    });
    expect(read.status).toBe(406);
  });
});
