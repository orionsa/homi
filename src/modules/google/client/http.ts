import { z } from "zod";

import type { Workbook } from "../rules/workbook";
import { GoogleCallError, type GoogleClient } from "./google-client";
import {
  apiError,
  check,
  fileIdSchema,
  isBusy,
  parseJson,
  pause,
  sender,
  shortCode,
  WAITS_MS,
  type HttpOptions,
  type Repeat,
} from "./send";
import { DRIVE_FILE_SCOPE, PERMISSIONS, type GoogleSettings } from "./settings";
import { newSpreadsheet, replaceTabsRequests, TAB_MARKER } from "./sheets-json";

/**
 * Google over plain `fetch` (specs 011 and 013, research R5): the token, Sheets,
 * Drive and Calendar addresses, each answer checked with Zod. How one request
 * is sent, tried again and refused is in send.ts.
 *
 * A 5xx can hide work that was done, so what isn't safe to do twice is
 * repeated only when Google says it did nothing (429, 503), and a refresh
 * looks at the spreadsheet again before each new try.
 *
 * This client can change files. The import never gets it: it reads through
 * sheet-reader.ts (spec 015, research R12).
 */
export type { HttpOptions };

const exchangeSchema = z.object({
  refresh_token: z.string().min(1),
  scope: z.string(),
  id_token: z.string(),
});
/** An import's visit: an access token alone (spec 015, research R2). */
const visitSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive(),
  scope: z.string(),
});
const refreshSchema = z.object({ access_token: z.string().min(1) });
const idTokenSchema = z.object({ email: z.email() });
const createdSchema = z.object({ spreadsheetId: fileIdSchema });
const tabsSchema = z.object({
  sheets: z.array(
    z.object({
      // Google leaves out a field whose value is zero or empty.
      properties: z.object({
        sheetId: z.number().int().default(0),
        title: z.string().default(""),
        gridProperties: z
          .object({
            rowCount: z.number().int().default(0),
            columnCount: z.number().int().default(0),
          })
          .default({ rowCount: 0, columnCount: 0 }),
      }),
      developerMetadata: z
        .array(
          z.object({ metadataKey: z.string().optional(), metadataValue: z.string().default("") }),
        )
        .default([]),
    }),
  ),
});
const fileSchema = z.object({ trashed: z.boolean().default(false) });
/** The calendar's id is Google's to choose; the database checks the same shape. */
const calendarSchema = z.object({
  id: z
    .string()
    .max(300)
    .regex(/^[^\s/?#]+$/),
});
const entrySchema = z.object({ status: z.string() });

/** An error of the token address. */
const tokenErrorSchema = z.object({ error: z.string() });

export function httpGoogleClient(
  settings: GoogleSettings,
  options: HttpOptions = {},
): GoogleClient {
  const send = sender(options);
  const waitsMs = options.waitsMs ?? WAITS_MS;

  async function askForToken(fields: Record<string, string>, repeat: Repeat): Promise<unknown> {
    const { status, body } = await send(
      settings.tokenUrl,
      {
        method: "POST",
        body: new URLSearchParams({
          client_id: settings.clientId,
          client_secret: settings.clientSecret,
          ...fields,
        }),
      },
      repeat,
    );
    if (status === 200) return body;
    const error = tokenErrorSchema.safeParse(body).data?.error;
    if (error === "invalid_grant") throw new GoogleCallError("access_lost", "invalid_grant");
    throw new GoogleCallError("temporary", shortCode(error) ?? `http_${status}`);
  }

  async function callApi(
    accessToken: string,
    method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
    url: string,
    { body, repeat = "whenBusy" }: { body?: unknown; repeat?: Repeat } = {},
  ): Promise<unknown> {
    const answer = await send(
      url,
      {
        method,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
      repeat,
    );
    // 204: done, with nothing to say (a deletion).
    if (answer.status === 200 || answer.status === 204) return answer.body;
    throw apiError(answer.status, answer.body);
  }

  const spreadsheetUrl = (fileId: string) => `${settings.sheetsUrl}/${encodeURIComponent(fileId)}`;
  const fileUrl = (fileId: string) => `${settings.filesUrl}/${encodeURIComponent(fileId)}`;
  const calendarUrl = (calendarId: string) =>
    `${settings.calendarsUrl}/${encodeURIComponent(calendarId)}`;
  /** Every write says that nobody gets an email about it (AC-2.5). */
  const entryUrl = (calendarId: string, entryId?: string) =>
    `${calendarUrl(calendarId)}/events${entryId ? `/${encodeURIComponent(entryId)}` : ""}?sendUpdates=none`;

  /** Whether it was there: "not found" is an answer here, not a failure. */
  async function unlessGone(call: Promise<unknown>): Promise<boolean> {
    try {
      await call;
      return true;
    } catch (error) {
      if (error instanceof GoogleCallError && error.kind === "gone") return false;
      throw error;
    }
  }

  /** Looks at the tabs as they are now, then rewrites Homi's in one write. */
  async function replaceOnce(
    accessToken: string,
    fileId: string,
    workbook: Workbook,
    beforeWrite?: () => Promise<void>,
  ) {
    const fields =
      "sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)),developerMetadata(metadataKey,metadataValue))";
    const { sheets } = check(
      tabsSchema,
      await callApi(accessToken, "GET", `${spreadsheetUrl(fileId)}?fields=${fields}`, {
        repeat: "never",
      }),
    );
    const existing = sheets.map(({ properties, developerMetadata }) => ({
      sheetId: properties.sheetId,
      title: properties.title,
      ...properties.gridProperties,
      marker:
        developerMetadata.find((each) => each.metadataKey === TAB_MARKER)?.metadataValue ?? null,
    }));
    await beforeWrite?.();
    await callApi(
      accessToken,
      "POST",
      `${spreadsheetUrl(fileId)}:batchUpdate?fields=spreadsheetId`,
      { body: { requests: replaceTabsRequests(existing, workbook) }, repeat: "never" },
    );
  }

  return {
    async exchangeCode(code, verifier, redirectUri, purpose = "drive") {
      const answer = check(
        exchangeSchema,
        await askForToken(
          {
            grant_type: "authorization_code",
            code,
            code_verifier: verifier,
            redirect_uri: redirectUri,
            // The code works once.
          },
          "whenNothingWasDone",
        ),
      );
      return {
        email: check(idTokenSchema, idTokenContent(answer.id_token)).email,
        refreshToken: answer.refresh_token,
        allowed: answer.scope.split(" ").includes(PERMISSIONS[purpose]),
      };
    },

    async exchangeForVisit(code, verifier, redirectUri) {
      const answer = check(
        visitSchema,
        await askForToken(
          {
            grant_type: "authorization_code",
            code,
            code_verifier: verifier,
            redirect_uri: redirectUri,
          },
          "whenNothingWasDone",
        ),
      );
      return {
        accessToken: answer.access_token,
        expiresAt: new Date(Date.now() + answer.expires_in * 1_000),
        allowed: answer.scope.split(" ").includes(DRIVE_FILE_SCOPE),
      };
    },

    async accessToken(refreshToken) {
      const answer = await askForToken(
        {
          grant_type: "refresh_token",
          refresh_token: refreshToken,
        },
        "whenBusy",
      );
      return check(refreshSchema, answer).access_token;
    },

    async createSpreadsheet(accessToken, workbook) {
      const answer = await callApi(
        accessToken,
        "POST",
        `${settings.sheetsUrl}?fields=spreadsheetId`,
        // Tried again after any 5xx, there could be two spreadsheets.
        { body: newSpreadsheet(workbook), repeat: "whenNothingWasDone" },
      );
      return { fileId: check(createdSchema, answer).spreadsheetId };
    },

    async replaceHomiTabs(accessToken, fileId, workbook, beforeWrite) {
      for (let attempt = 0; ; attempt++) {
        try {
          return await replaceOnce(accessToken, fileId, workbook, beforeWrite);
        } catch (error) {
          const wait = waitsMs[attempt];
          const busy = error instanceof GoogleCallError && isBusy(error.status ?? 0);
          if (!busy || wait === undefined) throw error;
          await pause(wait);
        }
      }
    },

    async fileState(accessToken, fileId) {
      try {
        const answer = await callApi(accessToken, "GET", `${fileUrl(fileId)}?fields=trashed`);
        return check(fileSchema, answer).trashed ? "trashed" : "present";
      } catch (error) {
        if (error instanceof GoogleCallError && error.kind === "gone") return "gone";
        throw error;
      }
    },

    async trash(accessToken, fileId) {
      await callApi(accessToken, "PATCH", `${fileUrl(fileId)}?fields=trashed`, {
        body: { trashed: true },
      });
    },

    async createCalendar(accessToken, timeZone) {
      const answer = await callApi(accessToken, "POST", `${settings.calendarsUrl}?fields=id`, {
        body: { summary: "Homi", timeZone },
        // Tried again after any 5xx, there could be two calendars.
        repeat: "whenNothingWasDone",
      });
      return { calendarId: check(calendarSchema, answer).id };
    },

    async calendarExists(accessToken, calendarId) {
      return unlessGone(callApi(accessToken, "GET", `${calendarUrl(calendarId)}?fields=id`));
    },

    async deleteCalendar(accessToken, calendarId) {
      await unlessGone(callApi(accessToken, "DELETE", calendarUrl(calendarId)));
    },

    async insertEntry(accessToken, calendarId, entry) {
      try {
        await callApi(accessToken, "POST", `${entryUrl(calendarId)}&fields=status`, {
          body: entry,
        });
        return "done";
      } catch (error) {
        if (error instanceof GoogleCallError && error.status === 409) return "already_exists";
        throw error;
      }
    },

    async replaceEntry(accessToken, calendarId, entry) {
      let status = "";
      const found = await unlessGone(
        callApi(accessToken, "PUT", `${entryUrl(calendarId, entry.id)}&fields=status`, {
          body: entry,
        }).then((answer) => {
          status = check(entrySchema, answer).status;
        }),
      );
      return found && status !== "cancelled" ? "done" : "missing";
    },

    async deleteEntry(accessToken, calendarId, entryId) {
      const found = await unlessGone(callApi(accessToken, "DELETE", entryUrl(calendarId, entryId)));
      return found ? "done" : "missing";
    },
  };
}

/**
 * What the id token says. It comes straight from Google over https, so its
 * signature needs no check (Google's OpenID Connect guide).
 */
function idTokenContent(idToken: string): unknown {
  return parseJson(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8"));
}
