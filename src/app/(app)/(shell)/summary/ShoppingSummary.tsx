"use client";

import { useTranslations } from "next-intl";

import { SummaryBars, SummaryCard } from "@/ui";

import { shoppingSummary } from "./shopping";

/**
 * A shopping list's summary card (spec 012, AC-3.1), on the list and in
 * shopping mode. On the list it takes the place of the line with the count,
 * so a change is announced as that line's was. In shopping mode the cart's
 * heading is announced (ShopView), so the card isn't.
 */
export function ShoppingSummary({
  items,
  inCart,
  going,
}: {
  /** How many items the list has. */
  items: number;
  /** In shopping mode: how many of them are ticked. */
  inCart?: number;
  /** Who is going shopping, in the sign's words, if anyone is. */
  going?: string;
}) {
  const t = useTranslations("summary.shopping");
  const shopping = useTranslations("shopping");
  const summary = shoppingSummary(items, inCart);
  const goingToo = going ? ` ${going}.` : "";
  const details = going ? [going] : [];
  if (summary?.kind === "cart") {
    return (
      <SummaryCard
        label={t("inCart")}
        value={String(summary.inCart)}
        unit={t("of", { count: summary.items })}
        details={details}
        sentence={`${t("cartSentence", { inCart: summary.inCart, count: summary.items })}${goingToo}`}
        bars={<SummaryBars kind="share" {...summary.bars} />}
      />
    );
  }
  if (inCart !== undefined) return null;
  return (
    // An empty list has no card, but emptying it is still said.
    <div aria-live="polite" className={summary ? undefined : "sr-only"}>
      {summary ? (
        <SummaryCard
          label={t("onList")}
          value={String(summary.items)}
          details={details}
          sentence={`${t("listSentence", { count: summary.items })}${goingToo}`}
        />
      ) : (
        shopping("itemCount", { count: 0 })
      )}
    </div>
  );
}
