import { z } from "zod";

import type { SpreadsheetTabs } from "@/lib/sheet-import/types";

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
};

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

export function sheetReader(
  settings: Pick<GoogleSettings, "sheetsUrl">,
  options: HttpOptions = {},
): SheetReader {
  const send = sender(options);

  async function read(accessToken: string, fileId: string, fields: string): Promise<unknown> {
    const url = new URL(`${settings.sheetsUrl}/${encodeURIComponent(fileId)}`);
    url.searchParams.set("fields", fields);
    const answer = await send(
      url.href,
      { method: "GET", headers: { Authorization: `Bearer ${accessToken}` } },
      "whenBusy",
    );
    if (answer.status !== 200) throw apiError(answer.status, answer.body);
    return answer.body;
  }

  return {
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
  };
}
