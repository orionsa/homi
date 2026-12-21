import { randomUUID } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { DOCUMENTS_BUCKET, documentFilePath } from "@/lib/document-files/paths";
import { readDocumentFile, uploadDocumentFile } from "@/lib/document-files/storage";
import { todayIn } from "@/lib/months";
import {
  attachFile,
  createDocument,
  deleteDocument,
  getDocument,
  getRenewalForTask,
  listCarLabels,
  listDeletedDocuments,
  listDocuments,
  listForBill,
  listUpcomingRenewals,
  newFilePath,
  recordRenewal,
  recreateRenewal,
  removeFile,
  restoreDocument,
  snoozeRenewal,
  updateDocument,
} from "@/modules/documents";
import { createBill } from "@/modules/finance";
import { addDays, cancelTask } from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, signIn, type TestMember } from "./fixtures";

// Spec 010, T023 (AC-8.1): the sweep. Every documents function, called by
// someone who isn't an active adult of the house (a member of another house,
// a removed member, a login without a house), refuses or answers nothing of
// the house's: the app checks (`requireMember`, the document's house) and
// row-level security and the bucket's rules check again. The tables' own
// isolation is also in tests/integration/isolation.test.ts and the bucket's
// rules in supabase/tests/documents.test.sql.

const fixtures = new Fixtures();
let dana: TestMember & { categories: Record<string, string> };
let outsider: TestMember;
let removed: TestMember;
let houseless: SignedInUser;

/** House A's rows the outsiders try. */
let ids: {
  document: string;
  task: string;
  deleted: string;
  cancelled: string;
  bill: string;
  file: string;
};

const run = <T>(user: SignedInUser, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(user, step, fixtures.db);
const inDays = (days: number) => addDays(todayIn("Asia/Jerusalem"), days);

async function storageFor(member: TestMember): Promise<SupabaseClient> {
  const token = await signIn(member);
  return createClient(inject("supabaseUrl"), inject("anonKey"), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** The refusal's code, or what it answered when it wasn't refused. */
async function outcome(step: Promise<unknown>): Promise<string> {
  try {
    const answer = await step;
    return `answered ${JSON.stringify(answer)}`;
  } catch (error) {
    return (error as { code?: string }).code ?? "refused";
  }
}

beforeAll(async () => {
  requireSupabaseApi();
  dana = await fixtures.moneyHouse("Access sweep house");
  outsider = await fixtures.houseWithMember("Access sweep other house");
  removed = await fixtures.removedMemberWithLogin(dana.houseId, "Access sweep former");
  houseless = await fixtures.loginWithoutHouse();

  const bill = await run(dana.user, (tx) =>
    createBill(tx, {
      name: "Car insurance bill",
      amount: 240000,
      categoryId: dana.categories.car!,
      frequency: "yearly",
      firstDueOn: inDays(30),
      isFixed: true,
    }),
  );
  const document = await run(dana.user, (tx) =>
    createDocument(tx, {
      name: "Car insurance",
      type: "insurance",
      expiresOn: inDays(20),
      carLabel: "Family car",
      recurringExpenseId: bill,
    }),
  );
  const task = (await run(dana.user, (tx) => getDocument(tx, document))).taskId!;
  const path = documentFilePath(dana.houseId, document, "application/pdf", randomUUID());
  const content = new Uint8Array(2000);
  content.set(new TextEncoder().encode("%PDF-1.7\n"));
  await uploadDocumentFile(
    path,
    new Blob([content], { type: "application/pdf" }),
    await storageFor(dana),
  );
  await run(dana.user, (tx) => attachFile(tx, document, { path, name: "policy.pdf", size: 2000 }));
  const deleted = await run(dana.user, (tx) =>
    createDocument(tx, { name: "Old warranty", type: "warranty", expiresOn: inDays(300) }),
  );
  await run(dana.user, (tx) => deleteDocument(tx, deleted));
  const cancelled = await run(dana.user, (tx) =>
    createDocument(tx, { name: "Car test", type: "car_test", expiresOn: inDays(10) }),
  );
  const cancelledTask = (await run(dana.user, (tx) => getDocument(tx, cancelled))).taskId!;
  await run(dana.user, (tx) => cancelTask(tx, cancelledTask, { seenStatus: "open" }));
  ids = { document, task, deleted, cancelled, bill, file: path };
});

afterAll(async () => {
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

describe("documents access", () => {
  it("010 AC-8.1 no one outside the house can read or change its documents, snoozes or files, through any documents function", async () => {
    const input = { name: "Changed", type: "insurance", expiresOn: inDays(40) };
    const people: { who: string; user: SignedInUser; refusal: string }[] = [
      { who: "a member of another house", user: outsider.user, refusal: "not-found" },
      { who: "a removed member", user: removed.user, refusal: "not-allowed" },
      { who: "a login without a house", user: houseless, refusal: "not-allowed" },
    ];
    for (const { who, user, refusal } of people) {
      // Changes: refused, whatever the id.
      const changes: Record<string, () => Promise<unknown>> = {
        updateDocument: () =>
          run(user, (tx) =>
            updateDocument(tx, ids.document, { ...input, seenUpdatedAt: new Date().toISOString() }),
          ),
        deleteDocument: () => run(user, (tx) => deleteDocument(tx, ids.document)),
        restoreDocument: () => run(user, (tx) => restoreDocument(tx, ids.deleted)),
        newFilePath: () => run(user, (tx) => newFilePath(tx, ids.document, "application/pdf")),
        removeFile: () => run(user, (tx) => removeFile(tx, ids.document)),
        recordRenewal: () => run(user, (tx) => recordRenewal(tx, ids.document, inDays(400))),
        recreateRenewal: () => run(user, (tx) => recreateRenewal(tx, ids.cancelled)),
        getDocument: () => run(user, (tx) => getDocument(tx, ids.document)),
      };
      for (const [name, step] of Object.entries(changes)) {
        expect(await outcome(step()), `${who}: ${name}`).toBe(refusal);
      }
      // Attaching a file under House A's path: refused (the path isn't theirs either).
      expect(
        await outcome(
          run(user, (tx) =>
            attachFile(tx, ids.document, { path: ids.file, name: "x.pdf", size: 1 }),
          ),
        ),
        `${who}: attachFile`,
      ).not.toMatch(/^answered/);
      // Snoozing House A's renewal: refused.
      expect(
        await outcome(run(user, (tx) => snoozeRenewal(tx, ids.task, 1))),
        `${who}: snoozeRenewal`,
      ).not.toMatch(/^answered/);
      // Making a document for House A's member or bill: refused.
      if (user === outsider.user) {
        expect(
          await outcome(
            run(user, (tx) => createDocument(tx, { ...input, memberId: dana.memberId })),
          ),
        ).toBe("not-found");
        expect(
          await outcome(
            run(user, (tx) => createDocument(tx, { ...input, recurringExpenseId: ids.bill })),
          ),
        ).toBe("bill-not-found");
      } else {
        expect(await outcome(run(user, (tx) => createDocument(tx, input))), who).toBe(
          "not-allowed",
        );
      }

      // Reads: nothing of House A's.
      if (user === outsider.user) {
        const own = async () => ({
          list: (await run(user, (tx) => listDocuments(tx))).map((row) => row.id),
          upcoming: (await run(user, (tx) => listUpcomingRenewals(tx))).map((row) => row.id),
          deleted: (await run(user, (tx) => listDeletedDocuments(tx))).map((row) => row.id),
          cars: await run(user, (tx) => listCarLabels(tx)),
          bill: await run(user, (tx) => listForBill(tx, ids.bill)),
          task: await run(user, (tx) => getRenewalForTask(tx, ids.task)),
        });
        expect(await own()).toEqual({
          list: [],
          upcoming: [],
          deleted: [],
          cars: [],
          bill: [],
          task: null,
        });
      } else {
        for (const [name, step] of Object.entries({
          listDocuments: () => run(user, (tx) => listDocuments(tx)),
          listUpcomingRenewals: () => run(user, (tx) => listUpcomingRenewals(tx)),
          listDeletedDocuments: () => run(user, (tx) => listDeletedDocuments(tx)),
          listCarLabels: () => run(user, (tx) => listCarLabels(tx)),
          listForBill: () => run(user, (tx) => listForBill(tx, ids.bill)),
          getRenewalForTask: () => run(user, (tx) => getRenewalForTask(tx, ids.task)),
        })) {
          expect(await outcome(step()), `${who}: ${name}`).toBe("not-allowed");
        }
      }

      // Straight against the database: row-level security shows and changes nothing.
      const direct = await run(user, async (tx) => {
        const documents = await sql<{ n: number }>`
          select count(*)::int as n from documents.documents where house_id = ${dana.houseId}`.execute(
          tx,
        );
        const snoozes = await sql<{ n: number }>`
          select count(*)::int as n from documents.renewal_snoozes where house_id = ${dana.houseId}`.execute(
          tx,
        );
        const changed = await sql`
          update documents.documents set name = 'Taken over' where id = ${ids.document}`.execute(
          tx,
        );
        return {
          documents: documents.rows[0]!.n,
          snoozes: snoozes.rows[0]!.n,
          changed: Number(changed.numAffectedRows ?? 0),
        };
      });
      expect(direct, who).toEqual({ documents: 0, snoozes: 0, changed: 0 });
    }

    // The file, by its exact path, with the outsider's own storage session.
    expect(await readDocumentFile(ids.file, await storageFor(outsider))).toBeNull();
    expect(await readDocumentFile(ids.file, await storageFor(removed))).toBeNull();

    // House A's document is as Dana left it.
    const after = await run(dana.user, (tx) => getDocument(tx, ids.document));
    expect(after).toMatchObject({ name: "Car insurance", state: "open" });
    expect(after.file?.path).toBe(ids.file);
  });
});
