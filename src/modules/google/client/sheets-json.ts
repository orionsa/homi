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

/** Some empty cells around Homi's, for trying a formula. A refresh empties them again. */
const SPARE_ROWS = 100;
const COLUMNS = 26;

/** The body of `spreadsheets.create`. */
export function newSpreadsheet(workbook: Workbook) {
  return {
    properties: { title: workbook.name },
    sheets: workbook.tabs.map((tab, index) => ({
      properties: tabProperties(tab, { sheetId: index + 1, index, title: tab.title }, workbook),
      data: [{ startRow: 0, startColumn: 0, rowData: rowsOf(tab) }],
      developerMetadata: [markerOf(tab)],
    })),
  };
}

/** One request of a `batchUpdate`: its name, and what it holds. */
export type SheetsRequest = Record<string, object>;

/** A tab as it is in the spreadsheet now, in the spreadsheet's order. */
export type ExistingTab = {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
  /** What its `homi-tab` marker says, or null for the adult's own tab. */
  marker: string | null;
};

/**
 * The requests of one `spreadsheets.batchUpdate` that rewrites Homi's tabs.
 *
 * Each of Homi's tabs is rewritten in place and never shrinks, so the adult's
 * own formulas that point at it keep working: they would break for good if
 * the tab were deleted and made again (AC-3.4). Only a month that's new gets
 * a new tab, and only one that's no longer exported loses its own.
 */
export function replaceTabsRequests(
  existing: readonly ExistingTab[],
  workbook: Workbook,
): SheetsRequest[] {
  // Only the first tab with a marker is Homi's: a later one is a copy the adult made.
  const homis = new Map<string, ExistingTab>();
  for (const tab of existing) {
    if (tab.marker !== null && !homis.has(tab.marker)) homis.set(tab.marker, tab);
  }
  const wanted = new Set<string>(workbook.tabs.map((tab) => tab.marker));
  const own = existing.filter((tab) => tab.marker === null || homis.get(tab.marker) !== tab);
  const gone = [...homis.values()].filter((tab) => !wanted.has(tab.marker!));

  const taken = new Set(own.map((tab) => titleKey(tab.title)));
  const planned = workbook.tabs.map((tab) => ({
    tab,
    old: homis.get(tab.marker),
    title: freeTitle(tab.title, taken),
  }));

  // Two tabs can't share a name even for a moment, so every tab that changes
  // its name or goes away first takes one nobody uses.
  const renamed = [
    ...gone,
    ...planned.flatMap(({ old, title }) => (old && old.title !== title ? [old] : [])),
  ].map(({ sheetId }) => ({
    updateSheetProperties: {
      properties: { sheetId, title: freeTitle(`homi-${sheetId}`, taken) },
      fields: "title",
    },
  }));

  const ids = unusedIds(existing, planned.length);
  const order = existing.map((tab) => tab.sheetId);
  let place = -1;
  const written = planned.flatMap(({ tab, old, title }): SheetsRequest[] => {
    const sheetId = old?.sheetId ?? ids.shift()!;
    // A new tab goes right after Homi's previous one; the others stay put.
    place = old ? order.indexOf(sheetId) : place + 1;
    if (!old) order.splice(place, 0, sheetId);
    const properties = tabProperties(tab, { sheetId, title }, workbook, old);
    const cells = writeCells(tab, sheetId, properties.gridProperties);
    if (old) {
      const fields = "title,rightToLeft,gridProperties.rowCount,gridProperties.columnCount";
      return [{ updateSheetProperties: { properties, fields } }, cells];
    }
    return [
      { addSheet: { properties: { ...properties, index: place } } },
      cells,
      {
        createDeveloperMetadata: {
          developerMetadata: { ...markerOf(tab), location: { sheetId } },
        },
      },
    ];
  });
  return [...renamed, ...written, ...gone.map(({ sheetId }) => ({ deleteSheet: { sheetId } }))];
}

/** Writes the tab's cells and empties every other cell of it. */
function writeCells(tab: Tab, sheetId: number, grid: Grid) {
  return {
    updateCells: {
      range: {
        sheetId,
        startRowIndex: 0,
        endRowIndex: grid.rowCount,
        startColumnIndex: 0,
        endColumnIndex: grid.columnCount,
      },
      rows: rowsOf(tab),
      fields: "userEnteredValue,userEnteredFormat",
    },
  };
}

const markerOf = (tab: Tab) => ({
  metadataKey: TAB_MARKER,
  metadataValue: tab.marker,
  visibility: "DOCUMENT",
});

type Grid = { rowCount: number; columnCount: number };

function tabProperties<Place extends { sheetId: number; title: string }>(
  tab: Tab,
  place: Place,
  { rightToLeft }: Workbook,
  atLeast: Grid = { rowCount: 0, columnCount: 0 },
) {
  return {
    ...place,
    rightToLeft,
    gridProperties: {
      rowCount: Math.max(atLeast.rowCount, tab.rows.length + SPARE_ROWS),
      columnCount: Math.max(atLeast.columnCount, COLUMNS),
    },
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
