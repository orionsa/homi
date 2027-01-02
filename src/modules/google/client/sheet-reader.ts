import { z } from "zod";

import type { SheetCell, SheetTab, SpreadsheetTabs } from "@/lib/sheet-import/types";

import { GoogleCallError } from "./google-client";
import { apiError, check, sender, type HttpOptions } from "./send";
import type { GoogleSettings } from "./settings";

/**
 * All the import can do with a spreadsheet the adult chose: read it (spec 015,
 * AC-7.5, research R12). Google's permission would allow more, so the limit is
 * here: one function sends the requests, it sends only GET, and it takes no
 * body. Never add a way to change a file to this client.
 */
export type SheetReader = {
  /** The spreadsheet's name and its ordinary tabs, in their order. */
  listTabs(accessToken: string, fileId: string): Promise<SpreadsheetTabs>;
  /**
   * Every cell of one tab, by its id. Refuses with `TabTooBigError` instead of
   * leaving rows out (research R3).
   */
  readTab(accessToken: string, fileId: string, tabId: number): Promise<SheetTab>;
};

/** Vercel's answers end at 4.5 MB, so a tab has to stay well under it. */
export const MAX_TAB_BYTES = 3_500_000;

export class TabTooBigError extends Error {
  constructor() {
    super("The tab is too big to read");
    this.name = "TabTooBigError";
  }
}

const spreadsheetSchema = z.object({
  properties: z.object({ title: z.string().default("") }),
  sheets: z.array(
    z.object({
      // Google leaves out a field whose value is zero, empty or false.
      properties: z.object({
        sheetId: z.number().int().default(0),
        title: z.string().default(""),
        sheetType: z.string().default("GRID"),
        hidden: z.boolean().default(false),
      }),
    }),
  ),
});

// Google leaves out an empty row, an empty cell, and a position that is zero.
const cellSchema = z.object({
  formattedValue: z.string().optional(),
  effectiveValue: z
    .object({
      numberValue: z.number().optional(),
      errorValue: z.object({}).optional(),
    })
    .optional(),
  effectiveFormat: z
    .object({ numberFormat: z.object({ type: z.string().optional() }).optional() })
    .optional(),
});
const tabSchema = z.object({
  sheets: z
    .array(
      z.object({
        properties: z.object({ sheetId: z.number().int().default(0) }),
        merges: z
          .array(
            z.object({
              startRowIndex: z.number().int().default(0),
              endRowIndex: z.number().int(),
              startColumnIndex: z.number().int().default(0),
              endColumnIndex: z.number().int(),
            }),
          )
          .default([]),
        data: z
          .array(
            z.object({
              rowData: z.array(z.object({ values: z.array(cellSchema).default([]) })).default([]),
            }),
          )
          .default([]),
      }),
    )
    .length(1),
});

/** What the import keeps of a cell, or null for an empty one. */
function cellOf(cell: z.infer<typeof cellSchema>): SheetCell | null {
  const text = cell.formattedValue ?? "";
  if (cell.effectiveValue?.errorValue) return { text, kind: "error" };
  if (text.trim() === "") return null;
  const number = cell.effectiveValue?.numberValue;
  if (number === undefined) return { text, kind: "text" };
  const isDate = /^DATE/.test(cell.effectiveFormat?.numberFormat?.type ?? "");
  return { text, number, kind: isDate ? "date" : "number" };
}

/** The list without the empty ones at its end. */
function trimmed<T>(list: T[], isEmpty: (item: T) => boolean): T[] {
  let length = list.length;
  while (length > 0 && isEmpty(list[length - 1]!)) length -= 1;
  return list.slice(0, length);
}

export function sheetReader(
  settings: Pick<GoogleSettings, "sheetsUrl">,
  options: HttpOptions = {},
): SheetReader {
  const send = sender(options);

  async function read(
    accessToken: string,
    fileId: string,
    fields: string,
    range?: string,
  ): Promise<unknown> {
    const url = new URL(`${settings.sheetsUrl}/${encodeURIComponent(fileId)}`);
    url.searchParams.set("fields", fields);
    if (range !== undefined) url.searchParams.set("ranges", range);
    const answer = await send(
      url.href,
      { method: "GET", headers: { Authorization: `Bearer ${accessToken}` } },
      "whenBusy",
    );
    if (answer.status !== 200) throw apiError(answer.status, answer.body);
    return answer.body;
  }

  const reader: SheetReader = {
    async listTabs(accessToken, fileId) {
      const { properties, sheets } = check(
        spreadsheetSchema,
        await read(
          accessToken,
          fileId,
          "properties(title),sheets(properties(sheetId,title,sheetType,hidden))",
        ),
      );
      return {
        name: properties.title,
        tabs: sheets
          .filter((sheet) => sheet.properties.sheetType === "GRID")
          .map(({ properties: { sheetId, title, hidden } }) => ({ id: sheetId, title, hidden })),
      };
    },

    async readTab(accessToken, fileId, tabId) {
      // A GET names a tab by its title, so the title is looked up first.
      const { tabs } = await reader.listTabs(accessToken, fileId);
      const title = tabs.find((tab) => tab.id === tabId)?.title;
      if (title === undefined) throw new GoogleCallError("gone", "no_tab");
      const { sheets } = check(
        tabSchema,
        await read(
          accessToken,
          fileId,
          "sheets(properties(sheetId),merges,data(rowData(values(formattedValue,effectiveValue(numberValue,errorValue),effectiveFormat(numberFormat(type))))))",
          `'${title.replaceAll("'", "''")}'`,
        ),
      );
      const sheet = sheets[0]!;
      // Renamed between the two calls, with another tab taking its name.
      if (sheet.properties.sheetId !== tabId) throw new GoogleCallError("temporary", "tab_changed");
      const rows = (sheet.data[0]?.rowData ?? []).map(({ values }) =>
        trimmed(values.map(cellOf), (cell) => cell === null),
      );
      const tab: SheetTab = {
        rows: trimmed(rows, (row) => row.length === 0),
        merges: sheet.merges.map((merge) => ({
          top: merge.startRowIndex,
          bottom: merge.endRowIndex,
          left: merge.startColumnIndex,
          right: merge.endColumnIndex,
        })),
      };
      if (Buffer.byteLength(JSON.stringify(tab)) > MAX_TAB_BYTES) throw new TabTooBigError();
      return tab;
    },
  };
  return reader;
}
