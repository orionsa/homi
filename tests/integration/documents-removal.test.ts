import { randomUUID } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { withSystemTransaction, withUserTransaction } from "@/lib/db/transaction";
import { DOCUMENTS_BUCKET, documentFilePath } from "@/lib/document-files/paths";
import { uploadDocumentFile } from "@/lib/document-files/storage";
import { todayIn } from "@/lib/months";
import {
  attachFile,
  createDocument,
  eraseMember,
  getDocument,
  snoozeRenewal,
} from "@/modules/documents";
import { addDays, markDone } from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, signIn, type TestMember } from "./fixtures";

// Spec 010, T022 (AC-8.5; research R10): erasing a person's account removes
// the documents that were theirs for good, with their files' paths answered
// for the bucket, the snoozes on them and their own, and the audit entries of
// all of these. Other members' documents and snoozes, and done renewal tasks,
// stay. The erasure path itself comes with the privacy spec: this is the
// documents part it calls (docs/runbooks/account-erasure.md).

const fixtures = new Fixtures();
let dana: TestMember;
let yoni: TestMember;
let storage: SupabaseClient;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);
const asSystem = <T>(step: Parameters<typeof withSystemTransaction<T>>[0]) =>
  withSystemTransaction(step, fixtures.db);

const inDays = (days: number) => addDays(todayIn("Asia/Jerusalem"), days);

const pdf = () => {
  const content = new Uint8Array(2000);
  content.set(new TextEncoder().encode("%PDF-1.7\n"));
  return new Blob([content], { type: "application/pdf" });
};

/** Uploads a PDF to a document's folder as Yoni; attached unless `attached` is false. */
async function storeFile(documentId: string, attached = true): Promise<string> {
  const path = documentFilePath(yoni.houseId, documentId, "application/pdf", randomUUID());
  await uploadDocumentFile(path, pdf(), storage);
  if (attached) {
    await as(yoni, (tx) => attachFile(tx, documentId, { path, name: "policy.pdf", size: 2000 }));
  }
  return path;
}

function newDocument(
  by: TestMember,
  input: { name: string; type: string; expiresOn: string; memberId?: string },
) {
  return as(by, (tx) => createDocument(tx, input));
}

async function count(query: ReturnType<typeof sql<{ count: number }>>): Promise<number> {
  const { rows } = await query.execute(fixtures.db);
  return rows[0]!.count;
}

beforeAll(async () => {
  requireSupabaseApi();
  dana = await fixtures.houseWithMember("Erasing documents house");
  yoni = await fixtures.memberWithLogin(dana.houseId, "adult", "Erasing documents Yoni");
  const token = await signIn(yoni);
  storage = createClient(inject("supabaseUrl"), inject("anonKey"), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
});

afterAll(async () => {
  // Whatever the test left in the bucket, removed with full access.
  const admin = createClient(inject("supabaseUrl"), inject("serviceRoleKey"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const stored = await sql<{ name: string }>`
    select name from storage.objects
    where bucket_id = 'documents' and name like ${`${dana.houseId}/%`}`.execute(fixtures.db);
  if (stored.rows.length > 0) {
    await admin.storage.from(DOCUMENTS_BUCKET).remove(stored.rows.map((row) => row.name));
  }
  await fixtures.cleanUp();
});

describe("eraseMember", () => {
  it("010 AC-8.5 erasing a member removes their documents and snoozes for good and answers every file path they had", async () => {
    // Yoni's: an ID document, a warranty whose renewal was done (with a
    // replaced file and a stored file that was never attached), and a car
    // test whose renewal Dana snoozed.
    const licence = await newDocument(dana, {
      name: "Yoni's driving licence",
      type: "licence",
      expiresOn: inDays(400),
      memberId: yoni.memberId,
    });
    const warranty = await newDocument(yoni, {
      name: "Yoni's laptop warranty",
      type: "warranty",
      expiresOn: inDays(10),
      memberId: yoni.memberId,
    });
    const doneTask = (await as(yoni, (tx) => getDocument(tx, warranty))).taskId!;
    await as(yoni, (tx) => markDone(tx, doneTask, { seenStatus: "open" }));
    const replaced = await storeFile(warranty);
    const current = await storeFile(warranty);
    const neverAttached = await storeFile(warranty, false);
    const carTest = await newDocument(dana, {
      name: "Yoni's car test",
      type: "car_test",
      expiresOn: inDays(20),
      memberId: yoni.memberId,
    });
    const carTask = (await as(dana, (tx) => getDocument(tx, carTest))).taskId!;
    await as(dana, (tx) => snoozeRenewal(tx, carTask, 1));

    // The house's: its renewal snoozed by both; only Yoni's snooze goes.
    const house = await newDocument(dana, {
      name: "Home insurance",
      type: "insurance",
      expiresOn: inDays(20),
    });
    const houseTask = (await as(dana, (tx) => getDocument(tx, house))).taskId!;
    await as(dana, (tx) => snoozeRenewal(tx, houseTask, 1));
    await as(yoni, (tx) => snoozeRenewal(tx, houseTask, 7));
    const theirs = [licence, warranty, carTest];
    const { rows: goingSnoozes } = await sql<{ id: string }>`
      select id from documents.renewal_snoozes
      where member_id = ${yoni.memberId} or document_id = any(${theirs}::uuid[])`.execute(
      fixtures.db,
    );
    expect(goingSnoozes).toHaveLength(2);
    const gone = [...theirs, ...goingSnoozes.map((row) => row.id)];

    const { filePaths } = await asSystem((tx) => eraseMember(tx, yoni.memberId));
    expect([...filePaths].sort()).toEqual([current, neverAttached, replaced].sort());

    // Their documents, the snoozes on them and their own, and the audit entries, are gone.
    expect(
      await count(sql<{ count: number }>`
        select count(*)::int as count from documents.documents where id = any(${theirs}::uuid[])`),
    ).toBe(0);
    expect(
      await count(sql<{ count: number }>`
        select count(*)::int as count from documents.renewal_snoozes
        where member_id = ${yoni.memberId} or document_id = any(${theirs}::uuid[])`),
    ).toBe(0);
    expect(
      await count(sql<{ count: number }>`
        select count(*)::int as count from platform.audit_log
        where table_name like 'documents.%' and row_id = any(${gone}::uuid[])`),
    ).toBe(0);

    // The house's document and Dana's snooze on it stay.
    const kept = await as(dana, (tx) => getDocument(tx, house));
    expect(kept.name).toBe("Home insurance");
    expect(
      await count(sql<{ count: number }>`
        select count(*)::int as count from documents.renewal_snoozes
        where member_id = ${dana.memberId} and document_id = ${house}`),
    ).toBe(1);
    // The done renewal task stays, under tasks' own erasure rules.
    const { rows } = await sql<{ status: string }>`
      select status from tasks.tasks where id = ${doneTask}`.execute(fixtures.db);
    expect(rows[0]?.status).toBe("done");
  });

  it("010 AC-8.5 a member's session can't erase anyone's documents", async () => {
    const own = await newDocument(yoni, {
      name: "Yoni's passport",
      type: "passport",
      expiresOn: inDays(800),
      memberId: yoni.memberId,
    });
    await expect(as(yoni, (tx) => eraseMember(tx, yoni.memberId))).rejects.toThrow();
    await expect(as(dana, (tx) => eraseMember(tx, yoni.memberId))).rejects.toThrow();
    expect((await as(dana, (tx) => getDocument(tx, own))).name).toBe("Yoni's passport");
  });
});
