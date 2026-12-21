import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatDate, formatDay, formatMoney, isolate } from "@/lib/format";
import { isReleased } from "@/lib/release";
import {
  getDocument,
  isDocumentError,
  isIdDocument,
  listDocuments,
  renewalKindFor,
} from "@/modules/documents";
import { Card, Chip, Columns, firstWord, Text, TextLink, UserText } from "@/ui";

import { documentWords, shownFile } from "../document-shown";
import { documentsPage } from "../documents-server";
import { DocumentButtons } from "../DocumentButtons";
import { DocumentsList } from "../DocumentsList";
import { DocumentsScreen } from "../DocumentsScreen";
import { DocumentFile } from "./DocumentFile";
import { EnterNewDate, RecreateRenewal } from "./RenewalActions";

/**
 * One document (spec 010, AC-3.5; contracts/routes.md `/documents/[id]`):
 * every field, its file (AC-1.5; none for an ID document, which says why,
 * AC-2.1), its linked bill opening it (AC-1.7), its renewal in words with its current task (who has it, or
 * the open pool) opening the task, "Renewed? Enter the new expiry date" after
 * a task done without one (AC-5.3), who cancelled it with "Create the renewal
 * task again" (AC-5.6), and its past renewals. From 1024 px the
 * list sits beside it (AC-3.6). Another house's
 * document, a deleted one or an unknown id: "page not found".
 */
export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { user, house } = await documentsPage();
  const { id } = await params;
  const t = await getTranslations("documents");
  const renewal = await getTranslations("tasks.renewal");
  const loaded = await withUserTransaction(user, async (tx) => {
    try {
      // The list beside it on a computer (AC-3.6).
      return { document: await getDocument(tx, id), all: await listDocuments(tx) };
    } catch (error) {
      if (isDocumentError(error) && error.code === "not-found") return null;
      throw error;
    }
  });
  if (!loaded) notFound();
  const { document, all } = loaded;
  const words = await documentWords();
  const owner = words.owner(document.owner);
  const state = words.state(document);

  const fields: { label: string; value: ReactNode }[] = [
    { label: t("page.type"), value: t(`types.${document.type}`) },
    {
      label: t("page.whose"),
      value: owner ? <UserText>{owner.label}</UserText> : t("page.house"),
    },
    {
      label: t("page.expiresOn"),
      value: `${formatDay(document.expiresOn)} · ${words.distance(document.daysToExpiry)}`,
    },
    { label: t("page.leadDays"), value: t("page.leadDaysValue", { count: document.leadDays }) },
  ];
  // The linked bill, only while it's live (AC-6.5) and money is released (AC-8.6).
  if (document.bill && (await isReleased("finance"))) {
    const amount = formatMoney(document.bill.amount);
    fields.push({
      label: t("page.bill"),
      value: (
        <TextLink href={`/money/bills/${document.bill.id}`}>
          <UserText>{document.bill.name}</UserText>
          {" · "}
          {document.bill.isFixed ? amount : t("page.aboutAmount", { amount })}
        </TextLink>
      ),
    });
  }
  if (document.notes) {
    fields.push({
      label: t("page.notes"),
      value: (
        <span className="whitespace-pre-line">
          <UserText>{document.notes}</UserText>
        </span>
      ),
    });
  }

  return (
    <DocumentsScreen title={document.name} userTitle back="/documents">
      <Columns
        main={
          <>
            <Card as="section">
              <dl className="flex flex-col gap-3">
                {fields.map((field) => (
                  <div key={field.label} className="flex flex-col gap-0.5">
                    <dt>
                      <Text variant="caption" tone="muted">
                        {field.label}
                      </Text>
                    </dt>
                    <dd>
                      <Text>{field.value}</Text>
                    </dd>
                  </div>
                ))}
              </dl>
            </Card>

            {isIdDocument(document.type) ? (
              <Text variant="caption" tone="muted">
                {t("file.idOnly")}
              </Text>
            ) : (
              <DocumentFile documentId={document.id} file={shownFile(document.file)} />
            )}

            <section className="flex flex-col gap-2" aria-labelledby="document-renewal">
              <Text variant="subtitle" as="h2" id="document-renewal">
                {t("page.renewal")}
              </Text>
              {state ? (
                <div className="flex">
                  <Chip tone={state.tone}>{state.label}</Chip>
                </div>
              ) : (
                <Text tone="muted">
                  {t("page.renewalLater", { date: formatDay(document.expiresOn) })}
                </Text>
              )}
              {document.task && document.state === "open" ? (
                <Text>
                  <TextLink href={`/tasks/${document.task.id}`}>
                    {renewal(renewalKindFor(document.type), { name: isolate(document.name) })}
                  </TextLink>
                </Text>
              ) : null}
              {document.state === "waiting_for_date" ? (
                <EnterNewDate documentId={document.id} />
              ) : null}
              {document.state === "cancelled" ? (
                <>
                  {document.cancelledBy ? (
                    <Text>
                      <UserText>
                        {t("page.cancelledBy", {
                          name: document.cancelledBy.former
                            ? t("row.former", { name: firstWord(document.cancelledBy.name) })
                            : firstWord(document.cancelledBy.name),
                        })}
                      </UserText>
                    </Text>
                  ) : null}
                  <RecreateRenewal documentId={document.id} />
                </>
              ) : null}
            </section>

            <section className="flex flex-col gap-2" aria-labelledby="document-history">
              <Text variant="subtitle" as="h2" id="document-history">
                {t("page.history")}
              </Text>
              {document.history.length === 0 ? (
                <Text tone="muted">{t("page.noHistory")}</Text>
              ) : (
                <ul className="flex flex-col gap-1" aria-label={t("page.history")}>
                  {document.history.map((entry) => (
                    <li key={entry.taskId}>
                      <Text>
                        {t("page.historyEntry", {
                          expiresOn: entry.dueOn ? formatDay(entry.dueOn) : "—",
                          name: entry.doneBy ? firstWord(entry.doneBy.name) : t("page.someone"),
                          date: formatDate(entry.doneAt, house.timeZone),
                        })}
                      </Text>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <DocumentButtons documentId={document.id} />
          </>
        }
        aside={
          // On a phone, one column: the list is a tap on Back away.
          <div className="hidden lg:block">
            <DocumentsList documents={all} current={document.id} />
          </div>
        }
      />
    </DocumentsScreen>
  );
}
