"use server";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { uploadDocumentFile } from "@/lib/document-files/storage";
import { safeNext } from "@/lib/safe-next";
import {
  attachFile,
  checkFile,
  createDocument,
  deleteDocument,
  DocumentError,
  isIdDocument,
  newFilePath,
  recordRenewal,
  recreateRenewal,
  removeFile,
  restoreDocument,
  updateDocument,
  type DocumentErrorCode,
  type DocumentFile,
  type DocumentType,
} from "@/modules/documents";

import { afterDocumentsChange, documentErrorOf, documentsAction } from "./documents-server";

/**
 * The documents screens' actions (spec 010, contracts/routes.md, "Rules for
 * the new routes"). Each checks both release switches and the session, then
 * calls the documents module in one user transaction; the module checks
 * everything again. Refusals come back as `DocumentError` codes, which the
 * screens translate.
 */

export type DocumentFormState =
  | { error: DocumentErrorCode }
  /** Saved; `fileError` when the document was saved but its new file wasn't. */
  | { done: "added" | "saved"; to: string; fileError?: DocumentErrorCode }
  | null;

export type DocumentActionResult = { error: DocumentErrorCode } | null;

/** A text field as sent; missing means "". */
function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/**
 * The document as the form sent it (DocumentForm). Only the owner chosen
 * counts: a member's id, or a car's name, or neither (AC-1.3).
 */
function documentFrom(formData: FormData) {
  const owner = text(formData, "owner");
  return {
    type: text(formData, "type"),
    name: text(formData, "name"),
    expiresOn: text(formData, "expiresOn"),
    memberId: owner === "member" ? text(formData, "memberId") : "",
    carLabel: owner === "car" ? text(formData, "carLabel") : "",
    leadDays: text(formData, "leadDays"),
    notes: text(formData, "notes"),
    recurringExpenseId: text(formData, "recurringExpenseId"),
  };
}

/** A file the form sent under `name`, or null when none was chosen. */
function fileIn(formData: FormData, name: string): File | null {
  const value = formData.get(name);
  return value instanceof File && value.size > 0 ? value : null;
}

/** Checks a sent file (AC-1.5): its size, type and first bytes. Refuses before anything is saved. */
async function checked(file: File): Promise<DocumentFile> {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  return checkFile({ name: file.name, size: file.size, type: file.type, head });
}

/**
 * Stores a checked file for a document and points the document at it
 * (research R7): a new path, uploaded with the person's own session, then
 * `attachFile`. If anything fails after the upload, the stored file is no
 * document's current file, so nobody can read it.
 */
async function storeFile(user: SignedInUser, documentId: string, file: File, valid: DocumentFile) {
  const path = await withUserTransaction(user, (tx) => newFilePath(tx, documentId, valid.type));
  try {
    await uploadDocumentFile(path, new Blob([file], { type: valid.type }));
  } catch {
    throw new DocumentError("invalid");
  }
  await withUserTransaction(user, (tx) =>
    attachFile(tx, documentId, { path, name: valid.name, size: valid.size }),
  );
}

/**
 * Adds a document (AC-1.1), then opens its page; or saves a change to one
 * (AC-6.1), refused `changed` if someone saved it since the form loaded.
 * With it, a new file (`file`, AC-1.5) or the current one removed
 * (`removeFile`, AC-6.4). An ID document never keeps one (AC-2.3).
 */
export async function saveDocumentAction(
  _previous: DocumentFormState,
  formData: FormData,
): Promise<DocumentFormState> {
  const documentId = text(formData, "documentId") || undefined;
  const user = await documentsAction(
    documentId ? `/documents/${documentId}/edit` : "/documents/new",
  );
  const document = documentFrom(formData);
  const isId = isIdDocument(document.type as DocumentType);
  const file = isId ? null : fileIn(formData, "file");
  let id = documentId;
  try {
    // A wrong file is refused before anything is saved.
    const valid = file ? await checked(file) : null;
    await withUserTransaction(user, async (tx) => {
      if (documentId) {
        await updateDocument(tx, documentId, {
          ...document,
          seenUpdatedAt: text(formData, "seenUpdatedAt"),
        });
        if (!isId && !file && text(formData, "removeFile") === "1") {
          await removeFile(tx, documentId);
        }
      } else {
        id = await createDocument(tx, document);
      }
    });
    if (file && valid) {
      try {
        await storeFile(user, id!, file, valid);
      } catch (error) {
        // The document is saved: open its form again, so the file can be tried again.
        await afterDocumentsChange();
        return {
          done: documentId ? "saved" : "added",
          to: `/documents/${id}/edit`,
          fileError: documentErrorOf(error),
        };
      }
    }
  } catch (error) {
    return { error: documentErrorOf(error) };
  }
  await afterDocumentsChange();
  const to = documentId
    ? safeNext(formData.get("back"), `/documents/${documentId}`)
    : `/documents/${id}`;
  return { done: documentId ? "saved" : "added", to };
}

/** "Attach a file" or "Replace" on a document's page (AC-1.5, AC-6.4): the file sent as `file`. */
export async function attachFileAction(
  documentId: string,
  formData: FormData,
): Promise<DocumentActionResult> {
  const user = await documentsAction(`/documents/${documentId}`);
  const file = fileIn(formData, "file");
  try {
    if (!file) throw new DocumentError("file-type");
    await storeFile(user, documentId, file, await checked(file));
  } catch (error) {
    return { error: documentErrorOf(error) };
  }
  await afterDocumentsChange();
  return null;
}

/** "Remove" on a document's page (AC-6.4): the document then shows no file. */
export async function removeFileAction(documentId: string): Promise<DocumentActionResult> {
  return change(`/documents/${documentId}`, (tx) => removeFile(tx, documentId));
}

/** Runs one change in a user transaction; a refusal comes back to the screen. */
async function change(
  path: string,
  step: Parameters<typeof withUserTransaction<void>>[1],
): Promise<DocumentActionResult> {
  const user = await documentsAction(path);
  try {
    await withUserTransaction(user, step);
  } catch (error) {
    return { error: documentErrorOf(error) };
  }
  await afterDocumentsChange();
  return null;
}

/** "Delete document" (AC-6.2): its open renewal task is cancelled with it. The page offers "Undo". */
export async function deleteDocumentAction(documentId: string): Promise<DocumentActionResult> {
  return change(`/documents/${documentId}`, (tx) => deleteDocument(tx, documentId));
}

/** Brings a deleted document back (AC-6.3): "Undo", or "Deleted documents". */
export async function restoreDocumentAction(documentId: string): Promise<DocumentActionResult> {
  return change("/documents/deleted", (tx) => restoreDocument(tx, documentId));
}

/**
 * "Renewed until?" (AC-5.1, AC-5.3): the document's new expiry date, after
 * its renewal task was marked done (the task page's dialog), or later on the
 * document ("Renewed? Enter the new expiry date"). A date on or before the
 * current one is refused `date-not-later`; the task stays done.
 */
export async function recordRenewalAction(
  documentId: string,
  newExpiresOn: string,
): Promise<DocumentActionResult> {
  return change(`/documents/${documentId}`, (tx) => recordRenewal(tx, documentId, newExpiresOn));
}

/** "Create the renewal task again" (AC-5.6), after its renewal task was cancelled or deleted. */
export async function recreateRenewalAction(documentId: string): Promise<DocumentActionResult> {
  return change(`/documents/${documentId}`, (tx) => recreateRenewal(tx, documentId));
}
