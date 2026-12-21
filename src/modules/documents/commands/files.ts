import { randomUUID } from "node:crypto";

import type { Transaction } from "@/lib/db/transaction";
import { documentFilePath, fileOwner } from "@/lib/document-files/paths";

import { requireMember } from "../current";
import { DocumentError, refusalsAsDocumentErrors } from "../errors";
import {
  documentFileSchema,
  idSchema,
  isIdDocument,
  MAX_FILE_BYTES,
  normalizeLine,
  type DocumentFile,
  type FileType,
} from "../schemas";
import { lockDocument } from "./document-store";

/**
 * Checks a file before it is uploaded (spec 010, AC-1.5; research R7): at
 * most 3 MB, a PDF, WebP or JPEG, and its first bytes what its type says (a
 * PDF starts with "%PDF-"). Refuses `file-too-big` or `file-type`, which the
 * screens turn into what's allowed.
 */
export function checkFile(file: unknown): DocumentFile {
  const parsed = documentFileSchema.safeParse(file);
  if (parsed.success) return parsed.data;
  const size = (file as { size?: unknown } | null)?.size;
  if (typeof size === "number" && size > MAX_FILE_BYTES) throw new DocumentError("file-too-big");
  // Another type, or the right type whose first bytes say otherwise (or it's empty).
  throw new DocumentError("file-type");
}

/**
 * A new path to upload a document's file to (research R7): under its house
 * and document, with a fresh random name. Refuses `id-document-file` for an
 * ID document before anything is uploaded (AC-2.2); the bucket and
 * `attachFile` refuse it again.
 */
export async function newFilePath(tx: Transaction, id: unknown, type: FileType): Promise<string> {
  const { house } = await requireMember(tx);
  const documentId = idSchema.safeParse(id);
  if (!documentId.success) throw new DocumentError("invalid");
  const document = await lockDocument(tx, house.id, documentId.data);
  if (isIdDocument(document.type)) throw new DocumentError("id-document-file");
  return documentFilePath(house.id, document.id, type, randomUUID());
}

/** A stored file, as the document points at it. */
export type AttachedFile = { path: string; name: string; size: number };

/**
 * Points a document at its file, once the server action has uploaded it
 * (contracts/documents-module.md, `attachFile`; research R7). The old file,
 * if any, can no longer be read: only the current one can (the bucket's
 * read rule). Refuses `id-document-file` for an ID document (AC-2.2) and
 * `invalid` for a path that isn't under this house and document.
 */
export async function attachFile(tx: Transaction, id: unknown, file: AttachedFile): Promise<void> {
  const { house } = await requireMember(tx);
  const documentId = idSchema.safeParse(id);
  if (!documentId.success) throw new DocumentError("invalid");
  const document = await lockDocument(tx, house.id, documentId.data);
  if (isIdDocument(document.type)) throw new DocumentError("id-document-file");
  const owner = fileOwner(file.path);
  if (owner?.houseId !== house.id || owner.documentId !== document.id) {
    throw new DocumentError("invalid");
  }
  const name = normalizeLine(file.name).slice(0, 120);
  if (name === "" || !Number.isInteger(file.size) || file.size < 1 || file.size > MAX_FILE_BYTES) {
    throw new DocumentError("invalid");
  }
  await refusalsAsDocumentErrors(() =>
    tx
      .updateTable("documents.documents")
      .set({ file_path: file.path, file_name: name, file_size: file.size })
      .where("id", "=", document.id)
      .execute(),
  );
}

/** Takes a document's file away (AC-6.4): the document shows none, and the file can't be read. */
export async function removeFile(tx: Transaction, id: unknown): Promise<void> {
  const { house } = await requireMember(tx);
  const documentId = idSchema.safeParse(id);
  if (!documentId.success) throw new DocumentError("invalid");
  const document = await lockDocument(tx, house.id, documentId.data);
  await tx
    .updateTable("documents.documents")
    .set({ file_path: null, file_name: null, file_size: null })
    .where("id", "=", document.id)
    .execute();
}
