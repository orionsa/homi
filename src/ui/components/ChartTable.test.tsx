import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ChartTable } from "./ChartTable";

// Spec 009, T009: the hidden table every chart draws (research R6; AC-3.9).

describe("ChartTable", () => {
  const html = renderToStaticMarkup(
    <ChartTable
      caption="Expenses by month"
      columns={["Month", "Expenses", "Change"]}
      rows={[
        { label: "January", cells: [{ amount: 123450 }, { text: "+12%" }] },
        { label: "February", cells: [{ amount: 42000, estimated: true }, { text: "new" }] },
        { label: "March", cells: [null, null] },
      ]}
      estimatedLabel="estimated"
      emptyLabel="No data"
    />,
  );

  it("is a real table, visually hidden, with its caption and headers", () => {
    expect(html).toMatch(/^<div class="sr-only"><table><caption>Expenses by month<\/caption>/);
    expect(html).toContain('<th scope="col">Month</th><th scope="col">Expenses</th>');
    expect(html).toContain('<th scope="row">January</th>');
  });

  it("writes amounts in their own direction, says which are estimated, and names empty cells", () => {
    expect(html).toContain('<td><bdi dir="ltr">₪1,234.50</bdi></td><td>+12%</td>');
    expect(html).toContain('<td><bdi dir="ltr">₪420.00</bdi> (estimated)</td>');
    expect(html).toContain("<td>No data</td><td>No data</td>");
  });
});
