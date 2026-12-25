import { describe, expect, it, vi } from "vitest";

import type { DocumentSummary } from "@/modules/documents";

import { soonestRenewal } from "./documents";

// "@/ui" would also load the fonts, which need Next.js.
vi.mock("@/ui", async () => await import("@/ui/components/SummaryBars"));

const document = (
  name: string,
  group: DocumentSummary["group"],
  daysToExpiry: number,
  leadDays = 30,
) => ({ name, group, daysToExpiry, leadDays });

describe("soonestRenewal (contracts/summary-cards.md, Documents)", () => {
  it("012 AC-3.2 the document is the first in Renew soon, with its days left", () => {
    const shown = [
      document("passport", "renew_soon", 12),
      document("insurance", "renew_soon", 20),
      document("licence", "later", 200),
      document("warranty", "expired", -3),
    ];
    expect(soonestRenewal(shown)).toMatchObject({ document: { name: "passport" }, days: 12 });
    // Whatever order the groups come in.
    expect(soonestRenewal([...shown].reverse())).toMatchObject({ document: { name: "insurance" } });
  });

  it("012 AC-3.2 the bars run from all of its lead days to none on the day itself", () => {
    const filled = (days: number, leadDays: number) =>
      soonestRenewal([document("passport", "renew_soon", days, leadDays)])!.bars;
    expect(filled(30, 30)).toEqual({ of: 20, filled: 20, hatched: 0 });
    expect(filled(29, 30)).toEqual({ of: 20, filled: 19, hatched: 0 });
    expect(filled(15, 30)).toEqual({ of: 20, filled: 10, hatched: 0 });
    // The last day still has a bar; the day itself has none.
    expect(filled(1, 180)).toEqual({ of: 20, filled: 1, hatched: 0 });
    expect(filled(0, 30)).toEqual({ of: 20, filled: 0, hatched: 0 });
    expect(filled(1, 1)).toEqual({ of: 20, filled: 20, hatched: 0 });
  });

  it("012 AC-3.6 with nothing in Renew soon there's no card", () => {
    expect(soonestRenewal([])).toBeNull();
    expect(
      soonestRenewal([document("licence", "later", 200), document("warranty", "expired", -3)]),
    ).toBeNull();
  });
});
