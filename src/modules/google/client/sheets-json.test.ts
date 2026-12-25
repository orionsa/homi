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

  const existing = (sheetId: number, title: string, marker: string | null, rowCount = 101) => ({
    sheetId,
    title,
    marker,
    rowCount,
    columnCount: 26,
  });
  const namesOf = (requests: ReturnType<typeof replaceTabsRequests>) =>
    requests.map((each) => Object.keys(each)[0]);

  it("011 AC-3.4 a replacement rewrites Homi's tabs in place, and never makes one smaller", () => {
    const requests = replaceTabsRequests(
      [existing(1, "About", "about", 5000), existing(2, "March 2026", "month:2026-03")],
      workbook,
    );
    expect(namesOf(requests)).toEqual([
      "updateSheetProperties",
      "updateCells",
      "updateSheetProperties",
      "updateCells",
    ]);
    expect(requests[0]).toMatchObject({
      updateSheetProperties: { properties: { sheetId: 1, gridProperties: { rowCount: 5000 } } },
    });
    // Every cell of the tab, so what isn't written is emptied.
    expect(requests[1]).toMatchObject({
      updateCells: { range: { sheetId: 1, startRowIndex: 0, endRowIndex: 5000 } },
    });
  });

  it("a new tab gets a free id, a place after Homi's others, and a free name", () => {
    const requests = replaceTabsRequests(
      [existing(1, "About", "about"), existing(3, "march 2026", null)],
      workbook,
    );
    expect(requests.find((each) => "addSheet" in each)).toMatchObject({
      addSheet: { properties: { sheetId: 2, index: 1, title: "March 2026 (2)" } },
    });
  });

  it("a month no longer exported loses its tab; a copy the adult made of a tab stays", () => {
    const requests = replaceTabsRequests(
      [
        existing(1, "About", "about"),
        existing(2, "March 2026", "month:2026-03"),
        // Google may copy the marker too.
        existing(9, "Copy of March 2026", "month:2026-03"),
        existing(4, "February 2026", "month:2026-02"),
      ],
      workbook,
    );
    expect(requests.filter((each) => "deleteSheet" in each)).toEqual([
      { deleteSheet: { sheetId: 4 } },
    ]);
    expect(JSON.stringify(requests)).not.toContain('"sheetId":9');
  });
});
