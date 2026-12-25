import type { DocumentSummary } from "@/modules/documents";
import { shareBars } from "@/ui";

/** The bars: the days left, out of the days before its expiry a renewal starts. */
export const LEAD_BARS = 20;

/**
 * The document on Documents' summary card (spec 012, AC-3.2, AC-3.6;
 * contracts/summary-cards.md "Documents"): the first in "Renew soon", soonest
 * first, of the documents shown, so it follows the filters. None: no card.
 */
export function soonestRenewal<
  Document extends Pick<DocumentSummary, "group" | "daysToExpiry" | "leadDays">,
>(
  documents: readonly Document[],
): {
  document: Document;
  /** 0 on the day itself. */
  days: number;
  bars: { of: number; filled: number; hatched: number };
} | null {
  const document = documents.find((each) => each.group === "renew_soon");
  if (!document) return null;
  const { daysToExpiry: days, leadDays } = document;
  return {
    document,
    days,
    bars: { of: LEAD_BARS, ...shareBars({ of: LEAD_BARS, value: days, max: leadDays }) },
  };
}
