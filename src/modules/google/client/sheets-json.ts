import type { Cell, Tab, Workbook } from "../rules/workbook";

/**
 * The workbook in the Google Sheets API's own form (spec 011, research R6;
 * contracts/sheet-layout.md, "Values"). Every value is sent as a typed value,
 * never as typed-in text, so nothing a person wrote can become a formula.
 */

/** The marker on every tab Homi writes. Its value says which tab it is. */
export const TAB_MARKER = "homi-tab";

const AMOUNT_FORMAT = { type: "CURRENCY", pattern: "₪#,##0.00" };
const DATE_FORMAT = { type: "DATE", pattern: "dd/mm/yyyy" };
const DATE_TIME_FORMAT = { type: "DATE_TIME", pattern: "dd/mm/yyyy hh:mm" };

/** Room for the adult's own notes and formulas next to and below Homi's cells. */
const SPARE_ROWS = 100;
const COLUMNS = 26;

/** The body of `spreadsheets.create`. */
export function newSpreadsheet(workbook: Workbook) {
  return {
    properties: { title: workbook.name },
    sheets: workbook.tabs.map((tab, index) => ({
      properties: tabProperties(tab, { sheetId: index + 1, index, title: tab.title }, workbook),
      data: [{ startRow: 0, startColumn: 0, rowData: rowsOf(tab) }],
      developerMetadata: [
        { metadataKey: TAB_MARKER, metadataValue: tab.marker, visibility: "DOCUMENT" },
      ],
    })),
  };
}

/** A tab as it is in the spreadsheet now. */
export type ExistingTab = { sheetId: number; title: string; isHomis: boolean };

/**
 * The requests of one `spreadsheets.batchUpdate` that swaps Homi's tabs for
 * new ones. Two tabs can't share a name, and a spreadsheet can't be without
 * tabs, so the old ones are renamed first and deleted last.
 */
export function replaceTabsRequests(existing: readonly ExistingTab[], workbook: Workbook) {
  const old = existing.filter((tab) => tab.isHomis);
  const taken = new Set(existing.filter((tab) => !tab.isHomis).map((tab) => titleKey(tab.title)));
  const ids = unusedIds(existing, workbook.tabs.length);
  return [
    ...old.map(({ sheetId }) => ({
      updateSheetProperties: {
        properties: { sheetId, title: freeTitle(`homi-old-${sheetId}`, taken) },
        fields: "title",
      },
    })),
    ...workbook.tabs.flatMap((tab, index) => {
      const sheetId = ids[index]!;
      const title = freeTitle(tab.title, taken);
      return [
        { addSheet: { properties: tabProperties(tab, { sheetId, index, title }, workbook) } },
        {
          updateCells: {
            start: { sheetId, rowIndex: 0, columnIndex: 0 },
            rows: rowsOf(tab),
            fields: "userEnteredValue,userEnteredFormat",
          },
        },
        {
          createDeveloperMetadata: {
            developerMetadata: {
              metadataKey: TAB_MARKER,
              metadataValue: tab.marker,
              visibility: "DOCUMENT",
              location: { sheetId },
            },
          },
        },
      ];
    }),
    ...old.map(({ sheetId }) => ({ deleteSheet: { sheetId } })),
  ];
}

function tabProperties(
  tab: Tab,
  place: { sheetId: number; index: number; title: string },
  { rightToLeft }: Workbook,
) {
  return {
    ...place,
    rightToLeft,
    gridProperties: { rowCount: tab.rows.length + SPARE_ROWS, columnCount: COLUMNS },
  };
}

const titleKey = (title: string) => title.toLowerCase();

/** The title, or "title (2)" when the adult's own tab already has it. Takes it. */
function freeTitle(title: string, taken: Set<string>): string {
  let free = title;
  for (let n = 2; taken.has(titleKey(free)); n++) free = `${title} (${n})`;
  taken.add(titleKey(free));
  return free;
}

/** The smallest tab ids nothing in the spreadsheet uses. */
function unusedIds(existing: readonly ExistingTab[], count: number): number[] {
  const used = new Set(existing.map((tab) => tab.sheetId));
  const ids: number[] = [];
  for (let id = 1; ids.length < count; id++) if (!used.has(id)) ids.push(id);
  return ids;
}

function rowsOf(tab: Tab) {
  return tab.rows.map((row) => ({ values: row.map(cellJson) }));
}

function cellJson(cell: Cell) {
  if (cell === null) return {};
  switch (cell.kind) {
    case "text":
      return {
        userEnteredValue: { stringValue: cell.text },
        ...(cell.bold ? { userEnteredFormat: { textFormat: { bold: true } } } : {}),
      };
    case "amount":
      return {
        userEnteredValue: { numberValue: cell.shekels },
        userEnteredFormat: {
          numberFormat: AMOUNT_FORMAT,
          ...(cell.bold ? { textFormat: { bold: true } } : {}),
        },
      };
    case "date":
      return {
        userEnteredValue: { numberValue: serialOf(cell.day) },
        userEnteredFormat: { numberFormat: DATE_FORMAT },
      };
    case "dateTime":
      return {
        userEnteredValue: { numberValue: serialOf(cell.day, cell.time) },
        userEnteredFormat: { numberFormat: DATE_TIME_FORMAT },
      };
  }
}

const DAY_MS = 86_400_000;

/** A spreadsheet's date: days since 30 December 1899, the time as part of a day. */
function serialOf(day: string, time = "00:00"): number {
  return (Date.parse(`${day}T${time}:00Z`) - Date.UTC(1899, 11, 30)) / DAY_MS;
}
