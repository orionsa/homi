import { randomUUID } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import { DOCUMENTS_BUCKET, documentFilePath } from "@/lib/document-files/paths";
import { readDocumentFile, uploadDocumentFile } from "@/lib/document-files/storage";
import {
  attachFile,
  checkFile,
  createDocument,
  deleteDocument,
  fileNameOf,
  MAX_FILE_BYTES,
  removeFile,
  updateDocument,
} from "@/modules/documents";

import { Fixtures, requireSupabaseApi, signIn, type TestMember } from "./fixtures";

// Spec 010, T013: documents' files (AC-1.5, AC-2.2, AC-2.3, AC-6.4; research
// R7), stored in the real bucket with each member's own session, the way the
// app does. The bucket's rules are tested on their own in
// supabase/tests/documents.test.sql.

const fixtures = new Fixtures();
let dana: TestMember;
let yoni: TestMember;
let other: TestMember;
let storage: { dana: SupabaseClient; yoni: SupabaseClient; other: SupabaseClient };

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

async function clientFor(member: TestMember): Promise<SupabaseClient> {
  const token = await signIn(member);
  return createClient(inject("supabaseUrl"), inject("anonKey"), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const encoder = new TextEncoder();
/** A small PDF-looking file: what matters to Homi is its type, size and first bytes. */
const pdf = (bytes = 2000) => {
  const content = new Uint8Array(bytes);
  content.set(encoder.encode("%PDF-1.7\n"));
  return new Blob([content], { type: "application/pdf" });
};
const webp = (bytes = 1000) => {
  const content = new Uint8Array(bytes);
  content.set(encoder.encode("RIFF"));
  content.set(encoder.encode("WEBP"), 8);
  return new Blob([content], { type: "image/webp" });
};

async function check(file: Blob, name: string) {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  return checkFile({ name, size: file.size, type: file.type, head });
}

function newDocument(type = "insurance", by: TestMember = dana): Promise<string> {
  return as(by, (tx) =>
    createDocument(tx, {
      name: `Doc ${randomUUID().slice(0, 6)}`,
      type,
      expiresOn: "2030-01-01",
    }),
  );
}

/** Uploads a file for a document as `by`, then points the document at it, as the app's action does. */
async function attach(documentId: string, file: Blob, by: TestMember = dana): Promise<string> {
  const path = documentFilePath(
    by.houseId,
    documentId,
    file.type as "application/pdf",
    randomUUID(),
  );
  await uploadDocumentFile(path, file, storage[by === dana ? "dana" : "yoni"]);
  await as(by, (tx) => attachFile(tx, documentId, { path, name: "policy.pdf", size: file.size }));
  return path;
}

async function refusal(step: Promise<unknown>): Promise<string> {
  try {
    await step;
  } catch (error) {
    return (error as { code?: string }).code ?? String(error);
  }
  throw new Error("Expected a refusal");
}

async function filePathOf(id: string): Promise<string | null> {
  const { rows } = await sql<{ file_path: string | null }>`
    select file_path from documents.documents where id = ${id}`.execute(fixtures.db);
  return rows[0]!.file_path;
}

beforeAll(async () => {
  requireSupabaseApi();
  dana = await fixtures.houseWithMember("Document files A");
  yoni = await fixtures.memberWithLogin(dana.houseId, "adult", "Document files partner");
  other = await fixtures.houseWithMember("Document files B");
  storage = {
    dana: await clientFor(dana),
    yoni: await clientFor(yoni),
    other: await clientFor(other),
  };
});

afterAll(async () => {
  // Test files are removed with full access (members may never delete one).
  const admin = createClient(inject("supabaseUrl"), inject("serviceRoleKey"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const stored = await sql<{ name: string }>`
    select name from storage.objects
    where bucket_id = 'documents'
      and (name like ${`${dana.houseId}/%`} or name like ${`${other.houseId}/%`})`.execute(
    fixtures.db,
  );
  if (stored.rows.length > 0) {
    await admin.storage.from(DOCUMENTS_BUCKET).remove(stored.rows.map((row) => row.name));
  }
  await fixtures.cleanUp();
});

describe("documents' files (AC-1.5, AC-2.2, AC-2.3, AC-6.4)", () => {
  it("010 AC-1.5 a PDF up to 3 MB or a photo is attached and read back; a bigger PDF or another type is refused with what's allowed", async () => {
    // What the action checks before uploading.
    await expect(check(pdf(), "policy.pdf")).resolves.toMatchObject({ type: "application/pdf" });
    await expect(check(webp(), "photo.webp")).resolves.toMatchObject({ type: "image/webp" });
    await expect(check(pdf(MAX_FILE_BYTES), "big.pdf")).resolves.toBeTruthy();
    expect(await refusal(check(pdf(MAX_FILE_BYTES + 1), "too-big.pdf"))).toBe("file-too-big");
    const docx = new Blob([encoder.encode("PK\u0003\u0004")], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    expect(await refusal(check(docx, "letter.docx"))).toBe("file-type");
    // A file that only claims to be a PDF.
    const fake = new Blob([encoder.encode("<html>")], { type: "application/pdf" });
    expect(await refusal(check(fake, "fake.pdf"))).toBe("file-type");

    // A PDF, stored and attached by Dana, read by the other adult.
    const id = await newDocument();
    const path = await attach(id, pdf());
    expect(path).toMatch(new RegExp(`^${dana.houseId}/documents/${id}/[0-9a-f-]{36}\\.pdf$`));
    expect(await filePathOf(id)).toBe(path);
    expect((await readDocumentFile(path, storage.yoni))?.size).toBe(2000);
    expect(await as(yoni, (tx) => fileNameOf(tx, path))).toBe("policy.pdf");

    // A photo, the same way.
    const photo = await attach(await newDocument(), webp(), yoni);
    expect((await readDocumentFile(photo, storage.dana))?.size).toBe(1000);

    // Another house sees neither the file nor its name.
    expect(await readDocumentFile(path, storage.other)).toBeNull();
    expect(await as(other, (tx) => fileNameOf(tx, path))).toBeNull();
  });

  it("010 AC-2.2 attachFile refuses a file for an ID document", async () => {
    const insurance = await newDocument();
    const stored = await attach(insurance, pdf());
    for (const type of ["passport", "id_card", "licence"]) {
      const id = await newDocument(type);
      // Even pointing it at a file already in storage, by a crafted request.
      const path = documentFilePath(dana.houseId, id, "application/pdf", randomUUID());
      expect(
        await refusal(as(dana, (tx) => attachFile(tx, id, { path, name: "scan.pdf", size: 10 }))),
      ).toBe("id-document-file");
      expect(
        await refusal(
          as(dana, (tx) => attachFile(tx, id, { path: stored, name: "scan.pdf", size: 10 })),
        ),
      ).toBe("id-document-file");
      // And the bucket refuses the upload itself.
      await expect(uploadDocumentFile(path, pdf(), storage.dana)).rejects.toThrow();
      expect(await filePathOf(id)).toBeNull();
    }
    // A path under another document or house is refused too.
    const elsewhere = documentFilePath(other.houseId, insurance, "application/pdf", randomUUID());
    expect(
      await refusal(
        as(dana, (tx) => attachFile(tx, insurance, { path: elsewhere, name: "x.pdf", size: 10 })),
      ),
    ).toBe("invalid");
  });

  it("010 AC-2.3 changing the type to an ID document drops the file, and its old address answers not found", async () => {
    const id = await newDocument();
    const path = await attach(id, pdf());
    const { rows } = await sql<{ name: string; updated_at: Date }>`
      select name, updated_at from documents.documents where id = ${id}`.execute(fixtures.db);
    await as(dana, (tx) =>
      updateDocument(tx, id, {
        name: rows[0]!.name,
        type: "passport",
        expiresOn: "2030-01-01",
        leadDays: 60,
        seenUpdatedAt: rows[0]!.updated_at.toISOString(),
      }),
    );
    expect(await filePathOf(id)).toBeNull();
    expect(await readDocumentFile(path, storage.dana)).toBeNull();
    expect(await readDocumentFile(path, storage.yoni)).toBeNull();
    expect(await as(dana, (tx) => fileNameOf(tx, path))).toBeNull();
  });

  it("010 AC-6.4 a replaced or removed file can't be read any more", async () => {
    const id = await newDocument();
    const first = await attach(id, pdf());
    const second = await attach(id, pdf(3000));
    expect(await filePathOf(id)).toBe(second);
    expect(await readDocumentFile(first, storage.dana)).toBeNull();
    expect((await readDocumentFile(second, storage.dana))?.size).toBe(3000);

    await as(dana, (tx) => removeFile(tx, id));
    expect(await filePathOf(id)).toBeNull();
    expect(await readDocumentFile(second, storage.dana)).toBeNull();
    expect(await as(dana, (tx) => fileNameOf(tx, second))).toBeNull();

    // A deleted document's file can't be read either.
    const gone = await newDocument();
    const path = await attach(gone, pdf());
    await as(dana, (tx) => deleteDocument(tx, gone));
    expect(await readDocumentFile(path, storage.dana)).toBeNull();
  });
});
