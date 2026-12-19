import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { DEFAULT_LEAD_DAYS, listCarLabels } from "@/modules/documents";
import { listMembers } from "@/modules/identity";

import { DocumentForm } from "../DocumentForm";
import { documentsPage } from "../documents-server";
import { DocumentsScreen } from "../DocumentsScreen";
import { formBills, formMembers } from "../form-data";

/**
 * Adding a document (spec 010, AC-1.1–AC-1.4, AC-1.6–AC-1.8;
 * contracts/routes.md `/documents/new`). Once saved, the document's page
 * opens.
 */
export default async function NewDocumentPage() {
  const { user } = await documentsPage();
  const t = await getTranslations("documents.form");
  const { members, cars, bills } = await withUserTransaction(user, async (tx) => ({
    members: await listMembers(tx),
    cars: await listCarLabels(tx),
    bills: await formBills(tx),
  }));
  return (
    <DocumentsScreen title={t("newTitle")} back="/documents" form>
      <DocumentForm
        members={formMembers(members)}
        cars={cars}
        bills={bills}
        back="/documents"
        values={{
          type: "insurance",
          name: "",
          owner: "house",
          memberId: "",
          carLabel: "",
          expiresOn: "",
          leadDays: String(DEFAULT_LEAD_DAYS),
          notes: "",
          recurringExpenseId: "",
        }}
      />
    </DocumentsScreen>
  );
}
