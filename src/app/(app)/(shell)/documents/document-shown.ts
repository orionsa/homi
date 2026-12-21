import "server-only";

import { getTranslations } from "next-intl/server";

import { documentFileUrl } from "@/lib/document-files/paths";
import { formatDay } from "@/lib/format";
import { photoUrl } from "@/lib/photos/paths";
import type { DocumentOwner, DocumentSummary } from "@/modules/documents";
import { firstWord, isMemberColor, type ChipTone, type DocumentRowProps } from "@/ui";

import type { ShownFile } from "./FileField";

/**
 * How a document is written on the screens (spec 010, AC-3.2): its owner,
 * how far its expiry date is, and its renewal state, in words, in the
 * person's language. Shared by the list, a document's page and Today.
 */
export async function documentWords() {
  const t = await getTranslations("documents");

  /** "in 12 days", "expires today", "expired 3 days ago". */
  function distance(daysToExpiry: number): string {
    if (daysToExpiry > 0) return t("row.inDays", { count: daysToExpiry });
    if (daysToExpiry === 0) return t("row.today");
    return t("row.expiredAgo", { count: -daysToExpiry });
  }

  /** The owner as the row shows it: a member with their colour ("former member" once gone), or a car. */
  function owner(of: DocumentOwner): DocumentRowProps["owner"] {
    if (of === null) return undefined;
    if (of.kind === "car") return { kind: "car", label: of.label, carLabel: t("row.car") };
    const first = firstWord(of.name);
    return {
      kind: "member",
      name: of.name,
      label: of.former ? t("row.former", { name: first }) : first,
      color: isMemberColor(of.color) ? of.color : 1,
      photoUrl: photoUrl(of.photoPath),
    };
  }

  /** The renewal state in words (research R2's table); none before the window. */
  function state(document: DocumentSummary): { label: string; tone: ChipTone } | undefined {
    switch (document.state) {
      case "open":
        return document.assignee
          ? { label: t("row.hasIt", { name: firstWord(document.assignee.name) }), tone: "info" }
          : { label: t("row.open"), tone: "accent" };
      case "waiting_for_date":
        return { label: t("row.waitingForDate"), tone: "warning" };
      case "cancelled":
        return { label: t("row.cancelled"), tone: "neutral" };
      case "due":
        return { label: t("row.due"), tone: "neutral" };
      case "later":
        return undefined;
    }
  }

  /** Everything a `DocumentRow` needs. */
  function row(document: DocumentSummary): DocumentRowProps {
    return {
      name: document.name,
      typeLabel: t(`types.${document.type}`),
      owner: owner(document.owner),
      expiresOn: formatDay(document.expiresOn),
      distance: distance(document.daysToExpiry),
      urgent: document.daysToExpiry <= 0,
      state: state(document),
      href: `/documents/${document.id}`,
    };
  }

  return { distance, owner, state, row };
}

/** A document's saved file as the screens show it, opening at Homi's own address (AC-8.2). */
export function shownFile(
  file: { path: string; name: string; size: number } | null,
): ShownFile | null {
  if (!file) return null;
  return {
    name: file.name,
    size: file.size,
    kind: file.path.endsWith(".pdf") ? "pdf" : "photo",
    href: documentFileUrl(file.path),
  };
}
