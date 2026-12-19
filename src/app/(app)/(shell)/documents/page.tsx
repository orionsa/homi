import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { listDocuments } from "@/modules/documents";
import { Button, EmptyState, FileText, Plus } from "@/ui";

import { documentsPage } from "./documents-server";
import { DocumentsList } from "./DocumentsList";
import { DocumentsScreen } from "./DocumentsScreen";

/**
 * Documents (spec 010, AC-3.1–AC-3.4; contracts/routes.md `/documents`):
 * the house's documents in three groups, "Renew soon", "Later" and
 * "Expired", each row with its owner, expiry date, how far it is and its
 * renewal state in words. With none, one line on what Documents is for,
 * and "Add".
 */
export default async function DocumentsPage() {
  const { user } = await documentsPage();
  const t = await getTranslations("documents");
  const documents = await withUserTransaction(user, (tx) => listDocuments(tx));

  return (
    <DocumentsScreen title={t("title")}>
      {documents.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={t("empty")}
          action={
            <Button href="/documents/new" icon={Plus}>
              {t("add")}
            </Button>
          }
        />
      ) : (
        <>
          <div>
            <Button href="/documents/new" icon={Plus}>
              {t("add")}
            </Button>
          </div>
          <DocumentsList documents={documents} />
        </>
      )}
    </DocumentsScreen>
  );
}
