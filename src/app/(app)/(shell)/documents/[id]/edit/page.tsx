import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { getDocument, isDocumentError, listCarLabels } from "@/modules/documents";
import { listMembers } from "@/modules/identity";

import { DocumentForm } from "../../DocumentForm";
import { shownFile } from "../../document-shown";
import { documentsPage } from "../../documents-server";
import { DocumentsScreen } from "../../DocumentsScreen";
import { formBills, formMembers } from "../../form-data";

/**
 * Editing a document (spec 010, AC-6.1, AC-4.6; contracts/routes.md
 * `/documents/[id]/edit`): the same form, filled. Any adult may edit it.
 * Another house's document, a deleted one or an unknown id: "page not found".
 */
export default async function EditDocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await documentsPage();
  const { id } = await params;
  const t = await getTranslations("documents.form");
  const loaded = await withUserTransaction(user, async (tx) => {
    try {
      return {
        document: await getDocument(tx, id),
        members: await listMembers(tx),
        cars: await listCarLabels(tx),
        bills: await formBills(tx),
      };
    } catch (error) {
      if (isDocumentError(error) && error.code === "not-found") return null;
      throw error;
    }
  });
  if (!loaded) notFound();
  const { document, members, bills } = loaded;
  const back = `/documents/${document.id}`;
  const choices = formMembers(members);
  // A member who has left stays on the document (AC-8.4) unless another is chosen.
  if (document.owner?.kind === "member" && !choices.some((each) => each.id === document.memberId)) {
    choices.push({ id: document.owner.id, label: document.owner.name });
  }

  return (
    <DocumentsScreen title={t("editTitle")} back={back} form>
      <DocumentForm
        documentId={document.id}
        seenUpdatedAt={document.updatedAt.toISOString()}
        members={choices}
        cars={loaded.cars}
        bills={bills}
        back={back}
        file={shownFile(document.file)}
        values={{
          type: document.type,
          name: document.name,
          owner: document.memberId ? "member" : document.carLabel ? "car" : "house",
          memberId: document.memberId ?? "",
          carLabel: document.carLabel ?? "",
          expiresOn: document.expiresOn,
          leadDays: String(document.leadDays),
          notes: document.notes ?? "",
          recurringExpenseId: document.recurringExpenseId ?? "",
        }}
      />
    </DocumentsScreen>
  );
}
