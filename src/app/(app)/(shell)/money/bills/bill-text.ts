import "server-only";

import { getLocale, getTranslations } from "next-intl/server";

import { formatMonth } from "@/lib/format";
import type { BillPeriod, BillSummary } from "@/modules/finance";
import type { MoneyRowStatus } from "@/ui";

/** How bills and their payments are described on the bills screens (spec 003, T012). */
export async function billText() {
  const t = await getTranslations("money");
  const locale = await getLocale();

  /** "January 2027" or "January 2027 – February 2027". */
  const monthsText = (months: readonly string[]) => {
    const first = months[0];
    const last = months.at(-1);
    if (!first || !last) return "";
    return first === last
      ? formatMonth(first, locale)
      : `${formatMonth(first, locale)} – ${formatMonth(last, locale)}`;
  };

  /** A bill's chips in lists: fixed or variable, payments waiting, a former payer. */
  const billStatuses = (bill: BillSummary): MoneyRowStatus[] => [
    bill.isFixed
      ? { label: t("bills.kinds.fixed"), tone: "neutral" }
      : { label: t("bills.kinds.variable"), tone: "estimate" },
    ...(bill.waiting > 0
      ? [{ label: t("bills.waitingCount", { count: bill.waiting }), tone: "warning" as const }]
      : []),
    ...(bill.payer?.former ? [{ label: t("status.formerMember"), tone: "neutral" as const }] : []),
  ];

  /** A payment's chips: paid, waiting, skipped or coming; expected or estimate while unpaid. */
  const periodStatuses = (period: BillPeriod): MoneyRowStatus[] => {
    if (period.status === "confirmed")
      return [{ label: t("bills.statuses.paid"), tone: "success" }];
    if (period.status === "skipped")
      return [{ label: t("bills.statuses.skipped"), tone: "neutral" }];
    return [
      period.waiting
        ? { label: t("bills.statuses.waiting"), tone: "warning" }
        : { label: t("bills.statuses.upcoming"), tone: "neutral" },
      period.kind === "expected"
        ? { label: t("status.expected"), tone: "info" }
        : { label: t("status.estimate"), tone: "estimate" },
    ];
  };

  return { t, monthsText, billStatuses, periodStatuses };
}
