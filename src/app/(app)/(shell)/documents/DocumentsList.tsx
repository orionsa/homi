import { getTranslations } from "next-intl/server";

import type { DocumentGroup, DocumentSummary } from "@/modules/documents";
import { DocumentRow, ListSection, RowList } from "@/ui";

import { documentWords } from "./document-shown";

const GROUPS: readonly DocumentGroup[] = ["renew_soon", "later", "expired"];

/**
 * The documents in their groups (AC-3.1): "Renew soon", "Later",
 * "Expired", in that order; a group with nothing in it isn't shown. The
 * documents come already in order (`listDocuments`).
 */
export async function DocumentsList({
  documents,
  current,
}: {
  documents: readonly DocumentSummary[];
  /** The document open beside the list (AC-3.6): its row is marked as the current page. */
  current?: string;
}) {
  const t = await getTranslations("documents.groups");
  const words = await documentWords();
  return (
    <div className="flex flex-col gap-6 look:gap-4 look:lg:gap-6">
      {GROUPS.map((group) => {
        const inGroup = documents.filter((document) => document.group === group);
        if (inGroup.length === 0) return null;
        const headingId = `documents-${group}`;
        return (
          <ListSection key={group} title={t(group)} id={headingId}>
            <RowList lines={false} label={t(group)}>
              {inGroup.map((document) => (
                <li key={document.id} aria-current={document.id === current ? "page" : undefined}>
                  <DocumentRow {...words.row(document)} />
                </li>
              ))}
            </RowList>
          </ListSection>
        );
      })}
    </div>
  );
}
