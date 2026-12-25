import { getTranslations } from "next-intl/server";

import type { DocumentSummary } from "@/modules/documents";
import { SummaryBars, SummaryCard } from "@/ui";

import { documentWords } from "../documents/document-shown";
import { soonestRenewal } from "./documents";

/**
 * Documents' summary card (spec 012, AC-3.1): the first document in "Renew
 * soon" and its days left, with whose it is, its expiry date and who has the
 * renewal in its row's own words. It opens the document.
 */
export async function DocumentsSummary({
  documents,
}: {
  /** The documents shown, after the filters. */
  documents: readonly DocumentSummary[];
}) {
  const soonest = soonestRenewal(documents);
  if (!soonest) return null;
  const { document, days, bars } = soonest;
  const t = await getTranslations("summary.documents");
  const groups = await getTranslations("documents.groups");
  const row = (await documentWords()).row(document);
  const { owner } = row;
  return (
    <SummaryCard
      href={row.href}
      label={groups("renew_soon")}
      value={days === 0 ? t("today") : String(days)}
      unit={days === 0 ? undefined : t("days", { count: days })}
      title={document.name}
      people={owner?.kind === "member" ? [owner] : []}
      details={[
        owner?.kind === "car" ? owner.label : undefined,
        row.expiresOn,
        row.state?.label,
      ].filter((each) => each !== undefined)}
      sentence={`${groups("renew_soon")}: ${[
        document.name,
        owner?.label,
        row.distance,
        row.expiresOn,
        row.state?.label,
      ]
        .filter(Boolean)
        .join(", ")}`}
      bars={<SummaryBars kind="share" {...bars} />}
    />
  );
}
