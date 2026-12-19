"use server";

import { withUserTransaction } from "@/lib/db/transaction";
import { createDocument, type DocumentErrorCode } from "@/modules/documents";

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

/** Adds a document (AC-1.1), then opens its page. */
export async function saveDocumentAction(
  _previous: DocumentFormState,
  formData: FormData,
): Promise<DocumentFormState> {
  const user = await documentsAction("/documents/new");
  const document = documentFrom(formData);
  let id: string;
  try {
    id = await withUserTransaction(user, (tx) => createDocument(tx, document));
  } catch (error) {
    return { error: documentErrorOf(error) };
  }
  revalidateDocuments();
  return { done: "added", to: `/documents/${id}` };
}
