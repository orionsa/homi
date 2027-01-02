/**
 * A fake Google (spec 011, research R13; spec 013, research R14): a small HTTP
 * server that stands in for Google's consent screen, token address, Sheets,
 * Drive and Calendar, so tests and local runs never reach the real one. It keeps everything in memory.
 *
 * - **Strict where Google is**: PKCE, one-time codes, files only their own
 *   account can see, unique tab names, and a `batchUpdate` that applies whole
 *   or not at all. A calendar entry's id can't be used twice, not even after it
 *   was deleted. A request in a shape Google wouldn't take is refused.
 * - **The file chooser** (spec 015): with `trigger_onepick`, its screen lists
 *   spreadsheets to choose from. A file a person made (`addSpreadsheet`) stays
 *   invisible to Homi until it's chosen there, and the access given is short.
 * - **Told to misbehave**: `mode` makes every API call busy, failing or slow, or
 *   (`losing`) does the work and hangs up without an answer;
 *   `setAccountMode` does so for one account, and can keep its calls waiting
 *   until told otherwise; `failNext` queues single answers; `withdraw`, `trash` and `remove` do what
 *   a person can do in their Google account, and `changeEntry`, `deleteEntry`,
 *   `addOwnEntry` and `deleteCalendar` what they can do in Google Calendar.
 * - **Looked at**: `spreadsheets` and `calendars` in tests, and a plain page at `/`.
 *
 * Started by tests, by Playwright, and by `npm run fake:google`. Written in
 * plain TypeScript that Node 24 runs directly (no build step).
 */
import { createHash, randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { z } from "zod";

import type { SheetTab } from "../../src/lib/sheet-import/types.ts";
import { FIRST_MONTH, PROBLEMS, SECOND_MONTH } from "./old-sheets.ts";

const DRIVE_FILE = "https://www.googleapis.com/auth/drive.file";
const SPREADSHEET = "application/vnd.google-apps.spreadsheet";
const CALENDAR = "https://www.googleapis.com/auth/calendar.app.created";

/** Text only the fake writes, so a test can prove it reached no log or screen. */
export const FAKE_MESSAGE = "fake-google-message-text";

const cellSchema = z.strictObject({
  userEnteredValue: z
    .union([
      z.strictObject({ stringValue: z.string() }),
      z.strictObject({ numberValue: z.number() }),
    ])
    .optional(),
  userEnteredFormat: z
    .strictObject({
      numberFormat: z
        .strictObject({ type: z.enum(["CURRENCY", "DATE", "DATE_TIME"]), pattern: z.string() })
        .optional(),
      textFormat: z.strictObject({ bold: z.boolean() }).optional(),
    })
    .optional(),
});
const rowsSchema = z.array(z.strictObject({ values: z.array(cellSchema) }));
const newTabSchema = z.strictObject({
  sheetId: z.number().int().min(0).max(2_147_483_647),
  index: z.number().int().min(0),
  title: z.string().min(1).max(100),
  rightToLeft: z.boolean(),
  gridProperties: z.strictObject({
    rowCount: z.number().int().positive(),
    columnCount: z.number().int().positive(),
  }),
});
const markerSchema = z.strictObject({
  metadataKey: z.string().min(1),
  metadataValue: z.string(),
  visibility: z.enum(["DOCUMENT", "PROJECT"]),
});
const createSchema = z.strictObject({
  properties: z.strictObject({ title: z.string().min(1) }),
  sheets: z
    .array(
      z.strictObject({
        properties: newTabSchema,
        data: z.tuple([
          z.strictObject({
            startRow: z.literal(0),
            startColumn: z.literal(0),
            rowData: rowsSchema,
          }),
        ]),
        developerMetadata: z.array(markerSchema),
      }),
    )
    .min(1),
});
const batchSchema = z.strictObject({
  requests: z
    .array(
      z.union([
        z.strictObject({
          updateSheetProperties: z.strictObject({
            properties: z.strictObject({ sheetId: z.number(), title: z.string().min(1) }),
            fields: z.literal("title"),
          }),
        }),
        z.strictObject({
          updateSheetProperties: z.strictObject({
            properties: newTabSchema.omit({ index: true }),
            fields: z.literal(
              "title,rightToLeft,gridProperties.rowCount,gridProperties.columnCount",
            ),
          }),
        }),
        z.strictObject({ addSheet: z.strictObject({ properties: newTabSchema }) }),
        z.strictObject({
          updateCells: z.strictObject({
            // The whole tab: cells the rows don't cover are emptied.
            range: z.strictObject({
              sheetId: z.number(),
              startRowIndex: z.literal(0),
              endRowIndex: z.number().int(),
              startColumnIndex: z.literal(0),
              endColumnIndex: z.number().int(),
            }),
            rows: rowsSchema,
            fields: z.literal("userEnteredValue,userEnteredFormat"),
          }),
        }),
        z.strictObject({
          createDeveloperMetadata: z.strictObject({
            developerMetadata: markerSchema.extend({
              location: z.strictObject({ sheetId: z.number() }),
            }),
          }),
        }),
        z.strictObject({ deleteSheet: z.strictObject({ sheetId: z.number() }) }),
      ]),
    )
    .min(1),
});

const zoneSchema = z.string().refine((zone) => {
  try {
    return Boolean(new Intl.DateTimeFormat("en-US", { timeZone: zone }));
  } catch {
    return false;
  }
});
const newCalendarSchema = z.strictObject({ summary: z.string().min(1), timeZone: zoneSchema });
const entryTimeSchema = z.union([
  z.strictObject({ dateTime: z.iso.datetime({ offset: true }), timeZone: zoneSchema }),
  z.strictObject({ date: z.iso.date() }),
]);
/** Only what Homi may send (contracts/calendar-entry.md): anything else is refused. */
const entrySchema = z
  .strictObject({
    // Google's own rule for an id the app chooses.
    id: z.string().regex(/^[a-v0-9]{5,1024}$/),
    status: z.literal("confirmed"),
    summary: z.string(),
    location: z.string().optional(),
    description: z.string(),
    start: entryTimeSchema,
    end: entryTimeSchema,
    transparency: z.enum(["opaque", "transparent"]),
    reminders: z.strictObject({ useDefault: z.boolean(), overrides: z.array(z.never()) }),
  })
  .refine(({ start, end }) => {
    if ("date" in start && "date" in end) return start.date < end.date;
    if ("dateTime" in start && "dateTime" in end) {
      return Date.parse(start.dateTime) < Date.parse(end.dateTime);
    }
    return false;
  });

export type FakeEntry = Omit<z.infer<typeof entrySchema>, "status"> & {
  /** Google keeps a deleted entry, as cancelled. */
  status: "confirmed" | "cancelled";
  /** Who made it: Homi, or the person in Google Calendar. */
  madeBy: "homi" | "person";
};
export type FakeCalendar = {
  id: string;
  summary: string;
  timeZone: string;
  /** The Google account it's in. */
  owner: string;
  entries: Map<string, FakeEntry>;
};

export type FakeCell = z.infer<typeof cellSchema>;
export type FakeTab = {
  sheetId: number;
  title: string;
  rightToLeft: boolean;
  rowCount: number;
  columnCount: number;
  /** Hidden in Google Sheets. */
  hidden?: boolean;
  /** A chart on a tab of its own, which has no cells. */
  chart?: boolean;
  metadata: z.infer<typeof markerSchema>[];
  rows: FakeCell[][];
  /** What a person typed in a tab of their own, for the import to read (spec 015). */
  typed?: SheetTab;
};
export type FakeSpreadsheet = {
  id: string;
  title: string;
  /** The Google account whose Drive it's in. */
  owner: string;
  trashed: boolean;
  /** Homi may use it: it made the file, or the person chose it for Homi. */
  open: boolean;
  tabs: FakeTab[];
};

type Grant = { email: string; scope: string };
type Code = Grant & { redirectUri: string; challenge: string; short: boolean };
export type FakeMode = "ok" | "busy" | "failing" | "slow" | "losing";
const MODES: readonly FakeMode[] = ["ok", "busy", "failing", "slow", "losing"];
/** One answer to give instead of the real one: a status, with Google's reason. */
export type FakeFailure = {
  status: number;
  /** Google's own word for it; null for an answer that gives none. */
  reason?: string | null;
  /** Do the work first, then answer with the failure, as a dropped answer would look. */
  afterDoing?: boolean;
};

export type FakeGoogle = {
  url: string;
  spreadsheets: Map<string, FakeSpreadsheet>;
  /** Every calendar that wasn't deleted, by its id. */
  calendars: Map<string, FakeCalendar>;
  /** Every call to the token, Sheets, Drive and Calendar addresses, for example "POST /token". */
  calls: string[];
  setMode(mode: FakeMode): void;
  /** The same for one Google account, over `setMode`; "ok" ends it. */
  setAccountMode(email: string, mode: FakeMode | "waiting"): void;
  /** Answers the next API calls with these, in order. */
  failNext(...failures: FakeFailure[]): void;
  /** The same, for the next `batchUpdate` only. */
  failNextWrite(failure: FakeFailure): void;
  /** A code as Google's screen would give it. */
  issueCode(input: {
    email: string;
    redirectUri: string;
    challenge: string;
    /** The Drive permission ticked. True when left out. */
    files?: boolean;
    /** The Calendar permission ticked. False when left out. */
    calendar?: boolean;
    /** From the file chooser: access for an hour, with no lasting part. */
    short?: boolean;
  }): string;
  /** The person makes a spreadsheet of their own, which Homi can't see until it's chosen. Returns its id. */
  addSpreadsheet(input: {
    owner: string;
    title: string;
    tabs: readonly { title: string; hidden?: boolean; chart?: boolean; typed?: SheetTab }[];
  }): string;
  /** The person chooses it for Homi, as in Google's file chooser. */
  choose(fileId: string): void;
  /** The person takes Homi's access away in their Google account. */
  withdraw(email: string): void;
  trash(fileId: string): void;
  /** Deleted for good. */
  remove(fileId: string): void;
  /** The person changes an entry in Google Calendar. */
  changeEntry(
    calendarId: string,
    entryId: string,
    changes: Partial<Pick<FakeEntry, "summary" | "location" | "start" | "end">>,
  ): void;
  deleteEntry(calendarId: string, entryId: string): void;
  /** The person adds an entry of their own; returns its id. */
  addOwnEntry(calendarId: string, summary: string): string;
  deleteCalendar(calendarId: string): void;
  /**
   * What an update of a deleted entry does: brings it back (the default, as
   * others report), answers "not found", or answers that it's still cancelled.
   */
  setRestoring(answer: "restores" | "refuses" | "stays_cancelled"): void;
  /** Forgets everything, and answers normally again. */
  reset(): void;
  close(): Promise<void>;
};

class Refusal extends Error {
  readonly status: number;
  readonly reason: string;
  constructor(status: number, reason: string) {
    super(reason);
    this.status = status;
    this.reason = reason;
  }
}

const random = () => randomBytes(24).toString("base64url");

export async function startFakeGoogle({
  port = 0,
  slowMs = 60_000,
}: { port?: number; slowMs?: number } = {}): Promise<FakeGoogle> {
  const spreadsheets = new Map<string, FakeSpreadsheet>();
  const calendars = new Map<string, FakeCalendar>();
  let restoring: Parameters<FakeGoogle["setRestoring"]>[0] = "restores";
  const codes = new Map<string, Code>();
  const refreshTokens = new Map<string, Grant>();
  const accessTokens = new Map<string, Grant>();
  const calls: string[] = [];
  const waiting = new Set<NodeJS.Timeout>();
  let failures: FakeFailure[] = [];
  let writeFailure: FakeFailure | undefined;
  let mode: FakeMode = "ok";
  const accountModes = new Map<string, FakeMode | "waiting">();

  const issueCode: FakeGoogle["issueCode"] = ({
    email,
    redirectUri,
    challenge,
    files = true,
    calendar = false,
    short = false,
  }) => {
    const code = `fake-code-${random()}`;
    codes.set(code, {
      email,
      redirectUri,
      challenge,
      short,
      scope: [
        ...(short ? [] : ["openid", "email"]),
        ...(files ? [DRIVE_FILE] : []),
        ...(calendar ? [CALENDAR] : []),
      ].join(" "),
    });
    return code;
  };
  const withdraw = (email: string) => {
    for (const tokens of [refreshTokens, accessTokens]) {
      for (const [token, grant] of tokens) if (grant.email === email) tokens.delete(token);
    }
  };
  const setAccountMode: FakeGoogle["setAccountMode"] = (email, next) => {
    if (next === "ok") accountModes.delete(email);
    else accountModes.set(email, next);
  };
  const known = (fileId: string) => {
    const file = spreadsheets.get(fileId);
    if (!file) throw new Error(`The fake Google has no file ${fileId}`);
    return file;
  };

  const addSpreadsheet: FakeGoogle["addSpreadsheet"] = ({ owner, title, tabs }) => {
    const id = `fake${random()}`;
    spreadsheets.set(id, {
      id,
      title,
      owner,
      trashed: false,
      open: false,
      tabs: tabs.map((tab, sheetId) => ({
        ...tab,
        sheetId,
        rightToLeft: false,
        rowCount: 1000,
        columnCount: 26,
        metadata: [],
        rows: [],
      })),
    });
    return id;
  };

  const knownEntry = (calendarId: string, entryId: string) => {
    const entry = calendars.get(calendarId)?.entries.get(entryId);
    if (!entry) throw new Error(`The fake Google has no entry ${entryId} in ${calendarId}`);
    return entry;
  };
  const addOwnEntry: FakeGoogle["addOwnEntry"] = (calendarId, summary) => {
    const calendar = calendars.get(calendarId);
    if (!calendar) throw new Error(`The fake Google has no calendar ${calendarId}`);
    const id = randomBytes(13).toString("hex");
    const start = new Date(Date.now() + 86_400_000);
    calendar.entries.set(id, {
      id,
      status: "confirmed",
      summary,
      description: "",
      start: { dateTime: start.toISOString(), timeZone: calendar.timeZone },
      end: {
        dateTime: new Date(start.getTime() + 3_600_000).toISOString(),
        timeZone: calendar.timeZone,
      },
      transparency: "opaque",
      reminders: { useDefault: true, overrides: [] },
      madeBy: "person",
    });
    return id;
  };

  function answerToken(form: URLSearchParams): unknown {
    if (!form.get("client_id") || !form.get("client_secret")) {
      throw new Refusal(401, "invalid_client");
    }
    if (form.get("grant_type") === "refresh_token") {
      const grant = refreshTokens.get(form.get("refresh_token") ?? "");
      if (!grant) throw new Refusal(400, "invalid_grant");
      return { ...newAccess(grant), token_type: "Bearer" };
    }
    if (form.get("grant_type") !== "authorization_code") {
      throw new Refusal(400, "unsupported_grant_type");
    }
    const code = form.get("code") ?? "";
    const grant = codes.get(code);
    codes.delete(code);
    const challenge = createHash("sha256")
      .update(form.get("code_verifier") ?? "")
      .digest("base64url");
    if (!grant || grant.challenge !== challenge) throw new Refusal(400, "invalid_grant");
    if (grant.redirectUri !== form.get("redirect_uri")) {
      throw new Refusal(400, "redirect_uri_mismatch");
    }
    if (grant.short) return { ...newAccess(grant), token_type: "Bearer" };
    const refreshToken = `fake-refresh-${random()}`;
    refreshTokens.set(refreshToken, grant);
    const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
    return {
      ...newAccess(grant),
      token_type: "Bearer",
      refresh_token: refreshToken,
      id_token: `${part({ alg: "none" })}.${part({ email: grant.email })}.${part("fake")}`,
    };
  }

  /** Whose call it is, from the token it came with. */
  function accountOf(request: IncomingMessage, body: string): string | undefined {
    const access = /^Bearer (.+)$/.exec(request.headers.authorization ?? "")?.[1];
    const refresh = new URLSearchParams(body).get("refresh_token");
    const grant = access ? accessTokens.get(access) : refreshTokens.get(refresh ?? "");
    return grant?.email;
  }

  function newAccess(grant: Grant) {
    const token = `fake-access-${random()}`;
    accessTokens.set(token, grant);
    return { access_token: token, expires_in: 3599, scope: grant.scope };
  }

  function answerApi(request: IncomingMessage, url: URL, body: string): unknown {
    const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? "")?.[1] ?? "";
    const grant = accessTokens.get(token);
    if (!grant) throw new Refusal(401, "authError");
    const forCalendar = url.pathname.startsWith("/calendar/");
    if (!grant.scope.split(" ").includes(forCalendar ? CALENDAR : DRIVE_FILE)) {
      throw new Refusal(403, "ACCESS_TOKEN_SCOPE_INSUFFICIENT");
    }
    if (forCalendar) return answerCalendar(request.method, url, body, grant.email);
    const own = (fileId: string) => {
      const file = spreadsheets.get(fileId);
      // Another account's file looks like no file at all.
      if (!file || !file.open || file.owner !== grant.email) throw new Refusal(404, "notFound");
      return file;
    };
    const { pathname } = url;

    if (request.method === "POST" && pathname === "/v4/spreadsheets") {
      const input = parse(createSchema, body);
      const tabs = input.sheets.map(({ properties, data, developerMetadata }) => ({
        ...newTab(properties),
        metadata: developerMetadata,
        rows: data[0].rowData.map((row) => row.values),
      }));
      checkTabs(tabs);
      const id = `fake${random()}`;
      spreadsheets.set(id, {
        id,
        title: input.properties.title,
        owner: grant.email,
        trashed: false,
        open: true,
        tabs,
      });
      return { spreadsheetId: id };
    }
    const batch = /^\/v4\/spreadsheets\/([\w-]+):batchUpdate$/.exec(pathname);
    if (request.method === "POST" && batch) {
      const file = own(batch[1]!);
      // Worked out on the side, and kept only when every request is fine.
      file.tabs = applyBatch(file.tabs, parse(batchSchema, body).requests);
      return { spreadsheetId: file.id };
    }
    const sheet = /^\/v4\/spreadsheets\/([\w-]+)$/.exec(pathname);
    if (request.method === "GET" && sheet) {
      const file = own(sheet[1]!);
      const range = url.searchParams.get("ranges");
      if (range !== null) {
        // One tab's cells, by its quoted title (spec 015, research R3).
        const title = /^'((?:[^']|'')*)'$/.exec(range)?.[1]?.replaceAll("''", "'");
        const tab = file.tabs.find((each) => each.title === title && !each.chart);
        if (!tab) throw new Refusal(400, "badRequest");
        return {
          sheets: [
            {
              properties: tab.sheetId ? { sheetId: tab.sheetId } : {},
              ...cellsOfTab(tab.typed ?? { rows: [], merges: [] }),
            },
          ],
        };
      }
      return {
        properties: { title: file.title },
        sheets: file.tabs.map((tab) => ({
          // Like Google, a zero id is left out, and so is an empty list.
          properties: {
            ...(tab.sheetId ? { sheetId: tab.sheetId } : {}),
            title: tab.title,
            sheetType: tab.chart ? "OBJECT" : "GRID",
            ...(tab.hidden ? { hidden: true } : {}),
            gridProperties: { rowCount: tab.rowCount, columnCount: tab.columnCount },
          },
          ...(tab.metadata.length > 0 ? { developerMetadata: tab.metadata } : {}),
        })),
      };
    }
    // Only for scripts/check-google-calendar.ts: does the access still work?
    if (request.method === "GET" && pathname === "/drive/v3/files") {
      const files = [...spreadsheets.values()].filter(
        (each) => each.open && each.owner === grant.email,
      );
      return { files: files.map(({ id }) => ({ id })) };
    }
    const file = /^\/drive\/v3\/files\/([\w-]+)$/.exec(pathname);
    if (request.method === "GET" && file) return { trashed: own(file[1]!).trashed };
    if (request.method === "PATCH" && file) {
      const found = own(file[1]!);
      found.trashed = parse(z.strictObject({ trashed: z.boolean() }), body).trashed;
      return { trashed: found.trashed };
    }
    throw new Refusal(404, "notFound");
  }

  /** The six calls of Google Calendar that Homi makes, and one its check makes. */
  function answerCalendar(
    method: string | undefined,
    url: URL,
    body: string,
    account: string,
  ): unknown {
    if (method === "POST" && url.pathname === "/calendar/v3/calendars") {
      const input = parse(newCalendarSchema, body);
      const id = `${randomBytes(16).toString("hex")}@group.calendar.google.com`;
      calendars.set(id, { id, ...input, owner: account, entries: new Map() });
      return { id };
    }
    const match = /^\/calendar\/v3\/calendars\/([^/]+)(\/events)?(?:\/([^/]+))?$/.exec(
      url.pathname,
    );
    const calendar = calendars.get(decodeURIComponent(match?.[1] ?? ""));
    // Another account's calendar looks like no calendar at all.
    if (!match || !calendar || calendar.owner !== account) throw new Refusal(404, "notFound");
    const [, , events, entryId] = match;
    if (!events) {
      if (entryId) throw new Refusal(404, "notFound");
      if (method === "GET") return { id: calendar.id };
      if (method !== "DELETE") throw new Refusal(404, "notFound");
      calendars.delete(calendar.id);
      return undefined;
    }

    // Only for scripts/check-google-calendar.ts: was it deleted?
    if (method === "GET" && entryId) {
      const entry = calendar.entries.get(entryId);
      if (!entry) throw new Refusal(404, "notFound");
      return { status: entry.status };
    }
    // Google's own default would email people about it.
    if (url.searchParams.get("sendUpdates") !== "none") throw new Refusal(400, "badRequest");
    if (method === "POST" && !entryId) {
      const entry = parse(entrySchema, body);
      // An id is taken for good, also by an entry that was deleted.
      if (calendar.entries.has(entry.id)) throw new Refusal(409, "duplicate");
      calendar.entries.set(entry.id, { ...entry, madeBy: "homi" });
      return { status: "confirmed" };
    }
    const before = calendar.entries.get(entryId ?? "");
    if (!before) throw new Refusal(404, "notFound");
    if (method === "PUT") {
      const entry = parse(entrySchema, body);
      if (entry.id !== before.id) throw new Refusal(400, "badRequest");
      if (before.status === "cancelled" && restoring !== "restores") {
        if (restoring === "refuses") throw new Refusal(404, "notFound");
        return { status: "cancelled" };
      }
      calendar.entries.set(entry.id, { ...entry, madeBy: before.madeBy });
      return { status: "confirmed" };
    }
    if (method === "DELETE") {
      if (before.status === "cancelled") throw new Refusal(410, "deleted");
      before.status = "cancelled";
      return undefined;
    }
    throw new Refusal(404, "notFound");
  }

  /** Google's screen: who, which permissions, and Allow or Cancel. */
  function consentPage(url: URL, response: ServerResponse): void {
    const query = url.searchParams;
    const problem = consentProblem(query);
    if (problem) return page(response, "Fake Google", `<p>${escape(problem)}</p>`, 400);
    const hidden = ["redirect_uri", "state", "code_challenge"]
      .map((name) => `<input type="hidden" name="${name}" value="${escape(query.get(name)!)}">`)
      .join("");
    if (query.get("trigger_onepick") === "true") return chooserPage(query, hidden, response);
    const asked = query.get("scope")!.split(" ");
    const permissions = [
      { scope: DRIVE_FILE, name: "files", label: "Files Homi creates in Google Drive" },
      { scope: CALENDAR, name: "calendar", label: "Calendars Homi creates in Google Calendar" },
    ]
      .filter(({ scope }) => asked.includes(scope))
      .map(
        ({ name, label }) =>
          `<p><label><input name="${name}" type="checkbox" value="1" checked> ${label}</label></p>`,
      )
      .join("");
    page(
      response,
      "Fake Google",
      `<p>Homi asks for: ${escape(query.get("scope")!)}</p>
      <form action="/consent" method="get">${hidden}
        <p><label>Google account <input name="email" type="email" value="dana.drive@example.com" required></label></p>
        ${permissions}
        <button name="answer" value="allow">Allow</button>
        <button name="answer" value="cancel">Cancel</button>
      </form>`,
    );
  }

  /** Google's file chooser: every spreadsheet, and Choose or Cancel. */
  function chooserPage(query: URLSearchParams, hidden: string, response: ServerResponse): void {
    const problem = chooserProblem(query);
    if (problem) return page(response, "Fake Google", `<p>${escape(problem)}</p>`, 400);
    const files = [...spreadsheets.values()]
      .reverse()
      .map(
        (file) =>
          `<p><label><input name="file" type="checkbox" value="${file.id}"> ${escape(file.title)} (${escape(file.owner)})</label></p>`,
      );
    page(
      response,
      "Fake Google",
      `<p>Choose a file for Homi</p>
      <form action="/consent" method="get">${hidden}
        ${files.join("") || "<p>No spreadsheets yet: make one on the fake Google's first page</p>"}
        <button name="answer" value="choose">Choose</button>
        <button name="answer" value="cancel">Cancel</button>
      </form>`,
    );
  }

  function consentAnswer(url: URL, response: ServerResponse): void {
    const query = url.searchParams;
    const redirectUri = query.get("redirect_uri") ?? "";
    if (!isLocal(redirectUri)) return page(response, "Fake Google", "<p>Not a local app</p>", 400);
    const back = new URL(redirectUri);
    if (query.get("answer") === "allow") {
      const code = issueCode({
        email: query.get("email") ?? "",
        redirectUri,
        challenge: query.get("code_challenge") ?? "",
        files: query.get("files") === "1",
        calendar: query.get("calendar") === "1",
      });
      back.searchParams.set("code", code);
    } else if (query.get("answer") === "choose") {
      const files = query.getAll("file").map(known);
      for (const file of files) file.open = true;
      const code = issueCode({
        email: files[0]?.owner ?? "",
        redirectUri,
        challenge: query.get("code_challenge") ?? "",
        files: query.get("files") !== "0",
        short: true,
      });
      back.searchParams.set("code", code);
      if (files.length > 0) {
        back.searchParams.set("picked_file_ids", files.map(({ id }) => id).join(","));
      }
    } else {
      back.searchParams.set("error", "access_denied");
    }
    back.searchParams.set("state", query.get("state") ?? "");
    redirect(response, back.href);
  }

  /** The plain page at `/`: how it answers, every spreadsheet, and every calendar's entries. */
  function homePage(response: ServerResponse): void {
    const button = (action: string, value: string, label: string) =>
      `<button name="${action}" value="${escape(value)}">${escape(label)}</button>`;
    const files = [...spreadsheets.values()].reverse().map(
      (file) =>
        `<li><a href="/spreadsheets/${file.id}">${escape(file.title)}</a>
        (${escape(file.owner)}${file.trashed ? ", in the trash" : ""})
        ${button("trash", file.id, "Move to trash")} ${button("withdraw", file.owner, "Withdraw Homi's access")}</li>`,
    );
    const withCalendars = [...calendars.values()].reverse().map((calendar) => {
      const entries = [...calendar.entries.values()]
        .filter((entry) => entry.status === "confirmed")
        .map((entry) => {
          const both = `${calendar.id}|${entry.id}`;
          return `<li>${escape(entry.summary)}: ${escape(shownTimes(entry))}
            ${entry.location ? `(${escape(entry.location)})` : ""} ${escape(entry.description)}
            ${button("changeEntry", both, "Change it")} ${button("deleteEntry", both, "Delete it")}</li>`;
        });
      return `<li>${escape(calendar.summary)} (${escape(calendar.owner)}, ${escape(calendar.timeZone)})
        ${button("addOwnEntry", calendar.id, "Add an entry of your own")}
        ${button("deleteCalendar", calendar.id, "Delete the calendar")}
        ${button("withdraw", calendar.owner, "Withdraw Homi's access")}
        <ul>${entries.join("") || "<li>No entries</li>"}</ul></li>`;
    });
    page(
      response,
      "Fake Google",
      `<form action="/control" method="post">
        <p>Answers now: <strong>${mode}</strong> ${MODES.map((each) => button("mode", each, each)).join(" ")}</p>
        <h2>Spreadsheets</h2>
        <p>${button("sample", "1", "Make a spreadsheet of your own")}</p><ul>${files.join("") || "<li>None yet</li>"}</ul>
        <h2>Calendars</h2><ul>${withCalendars.join("") || "<li>None yet</li>"}</ul>
      </form>`,
    );
  }

  function spreadsheetPage(file: FakeSpreadsheet, response: ServerResponse): void {
    const tabs = file.tabs.map(
      (tab) =>
        `<h2>${escape(tab.title)}</h2><table border="1" cellpadding="4" dir="${tab.rightToLeft ? "rtl" : "ltr"}">
        ${tab.rows.map((row) => `<tr>${row.map((cell) => `<td>${escape(shown(cell))}</td>`).join("")}</tr>`).join("")}
        </table>`,
    );
    page(response, file.title, tabs.join(""));
  }

  function control(form: URLSearchParams, response: ServerResponse): void {
    const wanted = MODES.find((each) => each === form.get("mode"));
    if (wanted) mode = wanted;
    const file = spreadsheets.get(form.get("trash") ?? "");
    if (file) file.trashed = true;
    // For the browser tests, which share one fake: only this account's calls.
    const account = form.get("account");
    const accountMode = [...MODES, "waiting" as const].find(
      (each) => each === form.get("accountMode"),
    );
    if (account && accountMode) setAccountMode(account, accountMode);
    const email = form.get("withdraw");
    if (email) withdraw(email);
    // A spreadsheet of the test's own, or new contents for its tabs: a JSON list of them.
    const tabs = JSON.parse(form.get("tabs") ?? "[]") as { title: string; typed: SheetTab }[];
    const title = form.get("title") ?? "Old money 2026";
    const existing = [...spreadsheets.values()].find((each) => each.title === title);
    for (const tab of existing?.tabs ?? []) {
      const change = tabs.find((each) => each.title === tab.title);
      if (change) tab.typed = change.typed;
    }
    if (tabs.length > 0 && !existing) {
      addSpreadsheet({ owner: account ?? "dana.drive@example.com", title, tabs });
    }
    if (form.has("sample")) {
      addSpreadsheet({
        owner: account ?? "dana.drive@example.com",
        title,
        tabs: [
          { title: "January 2026", typed: FIRST_MONTH },
          { title: "February 2026", typed: SECOND_MONTH },
          { title: "Old", hidden: true, typed: PROBLEMS },
        ],
      });
    }
    // For the browser tests: deleted for good, by its name.
    const gone = [...spreadsheets.values()].find((each) => each.title === form.get("remove"));
    if (gone) spreadsheets.delete(gone.id);
    const [calendarId, entryId] = (form.get("changeEntry") ?? form.get("deleteEntry") ?? "").split(
      "|",
    );
    const entry = calendars.get(calendarId ?? "")?.entries.get(entryId ?? "");
    if (entry && form.has("changeEntry")) entry.summary = `${entry.summary} (changed in Google)`;
    if (entry && form.has("deleteEntry")) entry.status = "cancelled";
    if (calendars.has(form.get("addOwnEntry") ?? "")) {
      addOwnEntry(form.get("addOwnEntry")!, "The person's own");
    }
    calendars.delete(form.get("deleteCalendar") ?? "");
    redirect(response, "/");
  }

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? "/", "http://fake");
    const body = await readBody(request);
    const { pathname } = url;
    if (request.method === "GET" && pathname === "/") return homePage(response);
    if (request.method === "GET" && pathname === "/o/oauth2/v2/auth") {
      return consentPage(url, response);
    }
    if (request.method === "GET" && pathname === "/consent") return consentAnswer(url, response);
    if (request.method === "POST" && pathname === "/control") {
      return control(new URLSearchParams(body), response);
    }
    const shownFile = spreadsheets.get(/^\/spreadsheets\/([\w-]+)$/.exec(pathname)?.[1] ?? "");
    if (request.method === "GET" && shownFile) return spreadsheetPage(shownFile, response);

    calls.push(`${request.method} ${pathname}`);
    const isToken = request.method === "POST" && pathname === "/token";
    try {
      let failure = failures.shift();
      if (!failure && pathname.endsWith(":batchUpdate")) {
        failure = writeFailure;
        writeFailure = undefined;
      }
      const refusal =
        failure &&
        new Refusal(
          failure.status,
          failure.reason === undefined ? "backendError" : (failure.reason ?? ""),
        );
      if (refusal && !failure?.afterDoing) throw refusal;
      const account = accountOf(request, body);
      while (account && accountModes.get(account) === "waiting" && !response.destroyed) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      const now = (account && accountModes.get(account)) || mode;
      if (now === "busy") throw new Refusal(429, "rateLimitExceeded");
      if (now === "failing") throw new Refusal(500, "backendError");
      if (now === "slow") {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            waiting.delete(timer);
            resolve();
          }, slowMs);
          waiting.add(timer);
        });
      }
      const answer = isToken
        ? answerToken(new URLSearchParams(body))
        : answerApi(request, url, body);
      if (refusal) throw refusal;
      // The work is done, and nobody hears of it.
      if (now === "losing" && !isToken) return void response.destroy();
      if (answer === undefined) response.writeHead(204).end();
      else json(response, 200, answer);
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      const { status, reason } = error;
      json(
        response,
        status,
        isToken
          ? { error: reason, error_description: FAKE_MESSAGE }
          : { error: { code: status, message: FAKE_MESSAGE, errors: reason ? [{ reason }] : [] } },
      );
    }
  }

  const server = createServer((request, response) => {
    handle(request, response).catch((error: unknown) => {
      // A fault in the fake itself, not a refusal it was told to give.
      console.error("The fake Google broke:", error);
      if (!response.headersSent) json(response, 500, { error: { code: 500 } });
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    spreadsheets,
    calendars,
    calls,
    setMode: (next) => {
      mode = next;
    },
    failNext: (...next) => {
      failures.push(...next);
    },
    failNextWrite: (failure) => {
      writeFailure = failure;
    },
    setAccountMode,
    issueCode,
    addSpreadsheet,
    choose: (fileId) => {
      known(fileId).open = true;
    },
    withdraw,
    trash: (fileId) => {
      known(fileId).trashed = true;
    },
    remove: (fileId) => {
      spreadsheets.delete(known(fileId).id);
    },
    changeEntry: (calendarId, entryId, changes) => {
      Object.assign(knownEntry(calendarId, entryId), changes);
    },
    deleteEntry: (calendarId, entryId) => {
      knownEntry(calendarId, entryId).status = "cancelled";
    },
    addOwnEntry,
    deleteCalendar: (calendarId) => {
      if (!calendars.delete(calendarId)) {
        throw new Error(`The fake Google has no calendar ${calendarId}`);
      }
    },
    setRestoring: (answer) => {
      restoring = answer;
    },
    reset: () => {
      for (const each of [spreadsheets, calendars, codes, refreshTokens, accessTokens]) {
        each.clear();
      }
      restoring = "restores";
      calls.length = 0;
      failures = [];
      writeFailure = undefined;
      accountModes.clear();
      mode = "ok";
    },
    close: async () => {
      for (const timer of waiting) clearTimeout(timer);
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

/** A tab's cells as Google sends them: what's zero or empty is left out. */
function cellsOfTab({ rows, merges }: SheetTab): object {
  const rowData = rows.map((row) => {
    const values = row.map((cell) => {
      if (cell === null) return {};
      if (cell.kind === "error") {
        return { formattedValue: cell.text, effectiveValue: { errorValue: { type: "REF" } } };
      }
      return {
        formattedValue: cell.text,
        effectiveValue:
          cell.number === undefined ? { stringValue: cell.text } : { numberValue: cell.number },
        ...(cell.kind === "date" ? { effectiveFormat: { numberFormat: { type: "DATE" } } } : {}),
      };
    });
    return values.length > 0 ? { values } : {};
  });
  return {
    ...(merges.length > 0
      ? {
          merges: merges.map(({ top, bottom, left, right }) => ({
            ...(top ? { startRowIndex: top } : {}),
            endRowIndex: bottom,
            ...(left ? { startColumnIndex: left } : {}),
            endColumnIndex: right,
          })),
        }
      : {}),
    data: [rowData.length > 0 ? { rowData } : {}],
  };
}

type BatchRequest = z.infer<typeof batchSchema>["requests"][number];

function applyBatch(before: readonly FakeTab[], requests: readonly BatchRequest[]): FakeTab[] {
  let tabs = structuredClone(before) as FakeTab[];
  const find = (sheetId: number) => {
    const tab = tabs.find((each) => each.sheetId === sheetId);
    if (!tab) throw new Refusal(400, "badRequest");
    return tab;
  };
  for (const request of requests) {
    if ("updateSheetProperties" in request) {
      const { properties } = request.updateSheetProperties;
      const tab = find(properties.sheetId);
      tab.title = properties.title;
      if ("gridProperties" in properties) {
        Object.assign(tab, properties.gridProperties, { rightToLeft: properties.rightToLeft });
      }
    } else if ("addSheet" in request) {
      const { properties } = request.addSheet;
      tabs.splice(properties.index, 0, newTab(properties));
    } else if ("updateCells" in request) {
      const { sheetId, endRowIndex, endColumnIndex } = request.updateCells.range;
      const tab = find(sheetId);
      if (endRowIndex !== tab.rowCount || endColumnIndex !== tab.columnCount) {
        throw new Refusal(400, "badRequest");
      }
      tab.rows = request.updateCells.rows.map((row) => row.values);
    } else if ("createDeveloperMetadata" in request) {
      const { location, ...marker } = request.createDeveloperMetadata.developerMetadata;
      find(location.sheetId).metadata.push(marker);
    } else {
      const { sheetId } = find(request.deleteSheet.sheetId);
      tabs = tabs.filter((tab) => tab.sheetId !== sheetId);
    }
    checkTabs(tabs);
  }
  return tabs;
}

function newTab(properties: z.infer<typeof newTabSchema>): FakeTab {
  const { sheetId, title, rightToLeft, gridProperties } = properties;
  return { sheetId, title, rightToLeft, ...gridProperties, metadata: [], rows: [] };
}

/** Google's own rules: at least one tab, no shared id or name, cells inside the grid. */
function checkTabs(tabs: readonly FakeTab[]): void {
  const ids = new Set(tabs.map((tab) => tab.sheetId));
  const titles = new Set(tabs.map((tab) => tab.title.toLowerCase()));
  const fits = tabs.every(
    (tab) =>
      tab.rows.length <= tab.rowCount && tab.rows.every((row) => row.length <= tab.columnCount),
  );
  if (tabs.length === 0 || ids.size < tabs.length || titles.size < tabs.length || !fits) {
    throw new Refusal(400, "badRequest");
  }
}

function consentProblem(query: URLSearchParams): string | null {
  if (!isLocal(query.get("redirect_uri") ?? "")) return "The return address isn't a local app";
  if (query.get("response_type") !== "code") return "response_type must be code";
  if (query.get("code_challenge_method") !== "S256") return "PKCE must use S256";
  for (const name of ["client_id", "scope", "state", "code_challenge"]) {
    if (!query.get(name)) return `${name} is missing`;
  }
  return null;
}

/** What Google asks of an app that wants its file chooser (spec 015, research R1). */
function chooserProblem(query: URLSearchParams): string | null {
  if (query.get("scope") !== DRIVE_FILE) return "The chooser takes the drive.file scope alone";
  if (query.get("prompt") !== "consent") return "The chooser needs prompt=consent";
  if (query.get("access_type") !== "online") return "Homi asks for short access only";
  if (query.get("mimetypes") !== SPREADSHEET) return "Homi asks for spreadsheets only";
  return null;
}

/** The fake only ever sends a browser back to an app on this computer. */
function isLocal(address: string): boolean {
  return URL.canParse(address) && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(address);
}

function parse<T>(schema: z.ZodType<T>, body: string): T {
  let content: unknown;
  try {
    content = JSON.parse(body);
  } catch {
    throw new Refusal(400, "parseError");
  }
  const parsed = schema.safeParse(content);
  if (!parsed.success) throw new Refusal(400, "badRequest");
  return parsed.data;
}

/** A cell as a person would see it in Google Sheets, near enough. */
function shown(cell: FakeCell): string {
  const value = cell.userEnteredValue;
  if (!value) return "";
  if ("stringValue" in value) return value.stringValue;
  const type = cell.userEnteredFormat?.numberFormat?.type;
  if (type === "CURRENCY") return `₪${value.numberValue.toFixed(2)}`;
  const moment = new Date(Math.round(Date.UTC(1899, 11, 30) + value.numberValue * 86_400_000));
  const iso = moment.toISOString();
  return type === "DATE" ? iso.slice(0, 10) : iso.slice(0, 16).replace("T", " ");
}

/** When an entry is, as the person would read it. */
function shownTimes({ start, end }: FakeEntry): string {
  const shownTime = (time: FakeEntry["start"]) =>
    "date" in time
      ? time.date
      : new Date(time.dateTime).toLocaleString("en-GB", {
          timeZone: time.timeZone,
          dateStyle: "medium",
          timeStyle: "short",
        });
  // Google's last day isn't part of the entry.
  const until = "date" in end ? `before ${end.date}` : shownTime(end);
  return `${shownTime(start)} – ${until}`;
}

function escape(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function readBody(request: IncomingMessage): Promise<string> {
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part as Buffer);
  return Buffer.concat(parts).toString("utf8");
}

function json(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(body));
}

function redirect(response: ServerResponse, address: string): void {
  response.writeHead(303, { Location: address });
  response.end();
}

function page(response: ServerResponse, title: string, content: string, status = 200): void {
  response.writeHead(status, { "Content-Type": "text/html; charset=utf-8" });
  response.end(
    `<!doctype html><html lang="en"><meta charset="utf-8"><title>${escape(title)}</title><h1>${escape(title)}</h1>${content}</html>`,
  );
}
