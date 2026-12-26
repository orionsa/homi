import { z } from "zod";

import type { GoogleFailure } from "../rules/failure";
import type { Workbook } from "../rules/workbook";
import { GoogleCallError, type GoogleClient } from "./google-client";
import { PERMISSIONS, type GoogleSettings } from "./settings";
import { newSpreadsheet, replaceTabsRequests, TAB_MARKER } from "./sheets-json";

/**
 * Google over plain `fetch` (specs 011 and 013, research R5): the token, Sheets,
 * Drive and Calendar addresses, each answer checked with Zod.
 *
 * - Each try has 20 seconds. A 429 or 5xx answer is tried twice more, after
 *   growing waits. A 5xx can hide work that was done, so what isn't safe to
 *   do twice is repeated only when Google says it did nothing (429, 503), and
 *   a refresh looks at the spreadsheet again before each new try.
 * - What goes wrong becomes a `GoogleCallError`: what kind it is and a short
 *   code. Google's message text and the tokens stay in here.
 */
const TIME_LIMIT_MS = 20_000;
const WAITS_MS = [1_000, 3_000];

export type HttpOptions = { timeLimitMs?: number; waitsMs?: readonly number[] };

/** The file is Google's to name; the database checks the same shape. */
const fileIdSchema = z.string().regex(/^[A-Za-z0-9_-]{20,100}$/);

const exchangeSchema = z.object({
  refresh_token: z.string().min(1),
  scope: z.string(),
  id_token: z.string(),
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

/** Google's two shapes of error: the token address's, and the APIs'. */
const tokenErrorSchema = z.object({ error: z.string() });
const apiErrorSchema = z.object({
  error: z.object({
    errors: z.array(z.object({ reason: z.string().optional() })).default([]),
    details: z.array(z.object({ reason: z.string().optional() })).default([]),
  }),
});

/**
 * Google answers 403 for many things: a full Drive, too much at once, an API
 * that's off in Homi's Google project, or no reason at all. Forgetting the
 * person's access can't be undone, so only these reasons mean it's lost;
 * a 403 that isn't listed is temporary.
 */
const ACCESS_LOST = new Set(["ACCESS_TOKEN_SCOPE_INSUFFICIENT", "insufficientPermissions"]);
/** The access is fine, but not to this one file any more: as good as gone. */
const FILE_LOST = new Set(["appNotAuthorizedToFile", "insufficientFilePermissions"]);

/** Which answers may be tried again. */
type Repeat = "whenBusy" | "whenNothingWasDone" | "never";
const isBusy = (status: number) => status === 429 || status >= 500;
const mayRepeat: Record<Repeat, (status: number) => boolean> = {
  whenBusy: isBusy,
  whenNothingWasDone: (status) => status === 429 || status === 503,
  never: () => false,
};

export function httpGoogleClient(
  settings: GoogleSettings,
  { timeLimitMs = TIME_LIMIT_MS, waitsMs = WAITS_MS }: HttpOptions = {},
): GoogleClient {
  /** One call, with its retries. Returns the last answer, whatever its status. */
  async function send(
    url: string,
    init: RequestInit,
    repeat: Repeat,
  ): Promise<{ status: number; body: unknown }> {
    for (let attempt = 0; ; attempt++) {
      const answer = await sendOnce(url, init);
      const wait = waitsMs[attempt];
      if (!mayRepeat[repeat](answer.status) || wait === undefined) return answer;
      await pause(wait);
    }
  }

  async function sendOnce(url: string, init: RequestInit) {
    try {
      const response = await fetch(url, {
        ...init,
        cache: "no-store",
        // Google's addresses don't redirect; a token must not follow one.
        redirect: "error",
        signal: AbortSignal.timeout(timeLimitMs),
      });
      const text = await response.text();
      return { status: response.status, body: parseJson(text) };
    } catch (error) {
      // The original error is dropped: it can name the address called.
      const late = error instanceof Error && error.name === "TimeoutError";
      throw new GoogleCallError("temporary", late ? "timeout" : "network");
    }
  }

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

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What a refused Sheets, Drive or Calendar call means (spec 011, research R9; spec 013, R7). */
function apiError(status: number, body: unknown): GoogleCallError {
  const error = apiErrorSchema.safeParse(body).data?.error;
  const reasons = [...(error?.errors ?? []), ...(error?.details ?? [])].flatMap(
    ({ reason }) => reason ?? [],
  );
  const code = shortCode(reasons[0]) ?? `http_${status}`;
  let kind: GoogleFailure = "temporary";
  if (status === 404 || status === 410) kind = "gone";
  else if (status === 401) kind = "access_lost";
  else if (status === 403) {
    if (reasons.some((reason) => ACCESS_LOST.has(reason))) kind = "access_lost";
    else if (reasons.some((reason) => FILE_LOST.has(reason))) kind = "gone";
  }
  return new GoogleCallError(kind, code, status);
}

/** Google's own error name as a code we can store, or null when it isn't one. */
function shortCode(name: string | undefined): string | null {
  const code = name?.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
  return code && /^[a-z0-9_]{1,40}$/.test(code) ? code : null;
}

function check<T>(schema: z.ZodType<T>, answer: unknown): T {
  const parsed = schema.safeParse(answer);
  // Zod's own error could quote the answer, tokens included.
  if (!parsed.success) throw new GoogleCallError("temporary", "unexpected_answer");
  return parsed.data;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * What the id token says. It comes straight from Google over https, so its
 * signature needs no check (Google's OpenID Connect guide).
 */
function idTokenContent(idToken: string): unknown {
  return parseJson(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8"));
}
