import "server-only";

import { getTranslations } from "next-intl/server";

import type { ChartColor, ProgressBarLabels } from "@/ui";

/** What a chart needs of a category: its name in the person's language and its colour. */
export type CategoryInfo = { name: string; color: ChartColor };

/**
 * The chart components' words (src/ui, research R6), translated once for a
 * page: the hidden tables' headers, "estimated" and "No data" (AC-3.9).
 */
export async function chartLabels() {
  const chart = await getTranslations("ui.chart");
  const progress: ProgressBarLabels = {
    part: chart("part"),
    amount: chart("amount"),
    value: chart("spent"),
    estimate: chart("ofWhichEstimated"),
    max: chart("budget"),
    estimated: chart("estimated"),
    overBy: (amount: string) => chart("overBy", { amount }),
  };
  return {
    progress,
    pie: {
      part: chart("category"),
      amount: chart("amount"),
      share: chart("share"),
      estimate: chart("ofWhichEstimated"),
      estimated: chart("estimated"),
    },
    share: {
      part: chart("part"),
      amount: chart("amount"),
      share: chart("share"),
      estimated: chart("estimated"),
    },
    comparison: {
      part: chart("category"),
      change: chart("change"),
      percent: chart("percent"),
      new: chart("new"),
      estimated: chart("estimated"),
    },
    trend: {
      estimatedLabel: chart("estimated"),
      emptyLabel: chart("noData"),
      monthHeader: chart("month"),
    },
    estimate: chart("estimate"),
    budget: chart("budget"),
    overBudget: chart("overBudget"),
  };
}

export type ChartLabels = Awaited<ReturnType<typeof chartLabels>>;

/** A month's short name under its column ("Mar") and its full name ("March 2027"). */
export function monthLabels(month: string, locale: string): { label: string; fullLabel: string } {
  const [year, number] = month.split("-").map(Number);
  const firstDay = new Date(Date.UTC(year!, number! - 1, 1));
  return {
    label: new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(firstDay),
    fullLabel: new Intl.DateTimeFormat(locale, {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(firstDay),
  };
}
