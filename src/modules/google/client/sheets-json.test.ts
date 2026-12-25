import { describe, expect, it } from "vitest";

import type { Workbook } from "../rules/workbook";
import { newSpreadsheet, replaceTabsRequests } from "./sheets-json";

const workbook: Workbook = {
  name: "Homi – Our house – money",
  rightToLeft: true,
  tabs: [
    {
      marker: "about",
      title: "About",
      rows: [
        [
          { kind: "text", text: "=1+1", bold: true },
          null,
          { kind: "amount", shekels: 12.5 },
          { kind: "date", day: "2026-03-01" },
          { kind: "dateTime", day: "2026-03-01", time: "06:00" },
        ],
        [],
      ],
    },
    { marker: "month:2026-03", title: "March 2026", rows: [] },
  ],
};

describe("the workbook in Google's form", () => {
  it("011 AC-2.8 amounts are shekel numbers, dates are dates, and text is never a formula", () => {
    const [about] = newSpreadsheet(workbook).sheets;
    expect(about!.data[0]!.rowData).toEqual([
      {
        values: [
          {
            userEnteredValue: { stringValue: "=1+1" },
            userEnteredFormat: { textFormat: { bold: true } },
          },
          {},
          {
            userEnteredValue: { numberValue: 12.5 },
            userEnteredFormat: { numberFormat: { type: "CURRENCY", pattern: "₪#,##0.00" } },
          },
          {
            // What Google Sheets itself shows for 1 March 2026 as a number.
            userEnteredValue: { numberValue: 46082 },
            userEnteredFormat: { numberFormat: { type: "DATE", pattern: "dd/mm/yyyy" } },
          },
          {
            userEnteredValue: { numberValue: 46082.25 },
            userEnteredFormat: { numberFormat: { type: "DATE_TIME", pattern: "dd/mm/yyyy hh:mm" } },
          },
        ],
      },
      { values: [] },
    ]);
  });

  it("every tab has its direction, its place and its marker", () => {
    const { properties, sheets } = newSpreadsheet(workbook);
    expect(properties.title).toBe("Homi – Our house – money");
    expect(
      sheets.map((sheet) => [
        sheet.properties.index,
        sheet.properties.title,
        sheet.properties.rightToLeft,
        sheet.developerMetadata[0]!.metadataValue,
      ]),
    ).toEqual([
      [0, "About", true, "about"],
      [1, "March 2026", true, "month:2026-03"],
    ]);
  });

  it("a replacement uses free ids, and a free name when the adult's own tab has it", () => {
    const requests = replaceTabsRequests(
      [
        { sheetId: 1, title: "About", isHomis: true },
        { sheetId: 3, title: "march 2026", isHomis: false },
      ],
      workbook,
    );
    const added = requests.flatMap((each) =>
      "addSheet" in each && each.addSheet ? [each.addSheet.properties] : [],
    );
    expect(added.map(({ sheetId, title }) => [sheetId, title])).toEqual([
      [2, "About"],
      [4, "March 2026 (2)"],
    ]);
    expect(requests.at(-1)).toEqual({ deleteSheet: { sheetId: 1 } });
  });
});
