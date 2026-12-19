import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatDate, formatDay } from "@/lib/format";
import { listDeletedDocuments } from "@/modules/documents";
import { Card, EmptyState, Text, Trash2 } from "@/ui";

import { documentsPage } from "../documents-server";
import { DocumentsScreen } from "../DocumentsScreen";
import { RestoreDocumentButton } from "./RestoreDocumentButton";

/**
 * "Deleted documents" (spec 010, AC-6.2, AC-6.3; contracts/routes.md
 * `/documents/deleted`): the house's deleted documents, most recently
 * deleted first, with "Restore" on each. A restored document inside its
 * window gets a new renewal task at once.
 */
export default async function DeletedDocumentsPage() {
  const { user, house } = await documentsPage();
  const t = await getTranslations("documents");
  const documents = await withUserTransaction(user, (tx) => listDeletedDocuments(tx));

  return (
    <DocumentsScreen title={t("deletedPage.title")} back="/documents">
      {documents.length === 0 ? (
        <EmptyState icon={Trash2} title={t("deletedPage.empty")} />
      ) : (
        <ul className="flex flex-col gap-3" aria-label={t("deletedPage.title")}>
          {documents.map((document) => (
            <li key={document.id}>
              <Card>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <Text truncate userText>
                      {document.name}
                    </Text>
                    <Text variant="caption" tone="muted">
                      {t("deletedPage.details", {
                        type: t(`types.${document.type}`),
                        expiresOn: formatDay(document.expiresOn),
                        date: formatDate(document.deletedAt, house.timeZone),
                      })}
                    </Text>
                  </div>
                  <RestoreDocumentButton documentId={document.id} />
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </DocumentsScreen>
  );
}
