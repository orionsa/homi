"use server";

import { withUserTransaction } from "@/lib/db/transaction";
import { safeNext } from "@/lib/safe-next";
import {
  createDocument,
  deleteDocument,
  restoreDocument,
  updateDocument,
  type DocumentErrorCode,
} from "@/modules/documents";

import { documentErrorOf, documentsAction, revalidateDocuments } from "./documents-server";

/**
 * The documents screens' actions (spec 010, contracts/routes.md, "Rules for
 * the new routes"). Each checks both release switches and the session, then
 * calls the documents module in one user transaction; the module checks
 * everything again. Refusals come back as `DocumentError` codes, which the
 * screens translate.
 */

export type DocumentFormState =
  { error: DocumentErrorCode } | { done: "added" | "saved"; to: string } | null;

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

/**
 * Adds a document (AC-1.1), then opens its page; or saves a change to one
 * (AC-6.1), refused `changed` if someone saved it since the form loaded.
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
  let id = documentId;
  try {
    await withUserTransaction(user, async (tx) => {
      if (documentId) {
        await updateDocument(tx, documentId, {
          ...document,
          seenUpdatedAt: text(formData, "seenUpdatedAt"),
        });
      } else {
        id = await createDocument(tx, document);
      }
    });
  } catch (error) {
    return { error: documentErrorOf(error) };
  }
  revalidateDocuments();
  const to = documentId
    ? safeNext(formData.get("back"), `/documents/${documentId}`)
    : `/documents/${id}`;
  return { done: documentId ? "saved" : "added", to };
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
  revalidateDocuments();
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
