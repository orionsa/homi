/**
 * A fake Google (spec 011, research R13): a small HTTP server that stands in
 * for Google's consent screen, token address, Sheets and Drive, so tests and
 * local runs never reach the real one. It keeps everything in memory.
 *
 * - **Strict where Google is**: PKCE, one-time codes, files only their own
 *   account can see, unique tab names, and a `batchUpdate` that applies whole
 *   or not at all. A request in a shape Google wouldn't take is refused.
 * - **Told to misbehave**: `mode` makes every API call busy, failing or slow;
 *   `setAccountMode` does so for one account, and can keep its calls waiting
 *   until told otherwise; `failNext` queues single answers; `withdraw`, `trash` and `remove` do what
 *   a person can do in their Google account.
 * - **Looked at**: `spreadsheets` in tests, and a plain page at `/`.
 *
 * Started by tests, by Playwright, and by `npm run fake:google`. Written in
 * plain TypeScript that Node 24 runs directly (no build step).
 */
import { createHash, randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { z } from "zod";

const DRIVE_FILE = "https://www.googleapis.com/auth/drive.file";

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

export type FakeCell = z.infer<typeof cellSchema>;
export type FakeTab = {
  sheetId: number;
  title: string;
  rightToLeft: boolean;
  rowCount: number;
  columnCount: number;
  metadata: z.infer<typeof markerSchema>[];
  rows: FakeCell[][];
};
export type FakeSpreadsheet = {
  id: string;
  title: string;
  /** The Google account whose Drive it's in. */
  owner: string;
  trashed: boolean;
  tabs: FakeTab[];
};

type Grant = { email: string; scope: string };
type Code = Grant & { redirectUri: string; challenge: string };
export type FakeMode = "ok" | "busy" | "failing" | "slow";
const MODES: readonly FakeMode[] = ["ok", "busy", "failing", "slow"];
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
  /** Every call to the token, Sheets and Drive addresses, for example "POST /token". */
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
  }): string;
  /** The person takes Homi's access away in their Google account. */
  withdraw(email: string): void;
  trash(fileId: string): void;
  /** Deleted for good. */
  remove(fileId: string): void;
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
  const codes = new Map<string, Code>();
  const refreshTokens = new Map<string, Grant>();
  const accessTokens = new Map<string, Grant>();
  const calls: string[] = [];
  const waiting = new Set<NodeJS.Timeout>();
  let failures: FakeFailure[] = [];
  let writeFailure: FakeFailure | undefined;
  let mode: FakeMode = "ok";
  const accountModes = new Map<string, FakeMode | "waiting">();

  const issueCode: FakeGoogle["issueCode"] = ({ email, redirectUri, challenge, files = true }) => {
    const code = `fake-code-${random()}`;
    codes.set(code, {
      email,
      redirectUri,
      challenge,
      scope: ["openid", "email", ...(files ? [DRIVE_FILE] : [])].join(" "),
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
    if (!grant.scope.split(" ").includes(DRIVE_FILE)) {
      throw new Refusal(403, "ACCESS_TOKEN_SCOPE_INSUFFICIENT");
    }
    const own = (fileId: string) => {
      const file = spreadsheets.get(fileId);
      // Another account's file looks like no file at all.
      if (!file || file.owner !== grant.email) throw new Refusal(404, "notFound");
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
      return {
        sheets: own(sheet[1]!).tabs.map((tab) => ({
          // Like Google, a zero id is left out, and so is an empty list.
          properties: {
            ...(tab.sheetId ? { sheetId: tab.sheetId } : {}),
            title: tab.title,
            gridProperties: { rowCount: tab.rowCount, columnCount: tab.columnCount },
          },
          ...(tab.metadata.length > 0 ? { developerMetadata: tab.metadata } : {}),
        })),
      };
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

  /** Google's screen: who, which permissions, and Allow or Cancel. */
  function consentPage(url: URL, response: ServerResponse): void {
    const query = url.searchParams;
    const problem = consentProblem(query);
    if (problem) return page(response, "Fake Google", `<p>${escape(problem)}</p>`, 400);
    const hidden = ["redirect_uri", "state", "code_challenge"]
      .map((name) => `<input type="hidden" name="${name}" value="${escape(query.get(name)!)}">`)
      .join("");
    page(
      response,
      "Fake Google",
      `<p>Homi asks for: ${escape(query.get("scope")!)}</p>
      <form action="/consent" method="get">${hidden}
        <p><label>Google account <input name="email" type="email" value="dana.drive@example.com" required></label></p>
        <p><label><input name="files" type="checkbox" value="1" checked> Files Homi creates in Google Drive</label></p>
        <button name="answer" value="allow">Allow</button>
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
      });
      back.searchParams.set("code", code);
    } else {
      back.searchParams.set("error", "access_denied");
    }
    back.searchParams.set("state", query.get("state") ?? "");
    redirect(response, back.href);
  }

  /** The plain page at `/`: how it answers, and every spreadsheet's tabs. */
  function homePage(response: ServerResponse): void {
    const button = (action: string, value: string, label: string) =>
      `<button name="${action}" value="${escape(value)}">${escape(label)}</button>`;
    const files = [...spreadsheets.values()].reverse().map(
      (file) =>
        `<li><a href="/spreadsheets/${file.id}">${escape(file.title)}</a>
        (${escape(file.owner)}${file.trashed ? ", in the trash" : ""})
        ${button("trash", file.id, "Move to trash")} ${button("withdraw", file.owner, "Withdraw Homi's access")}</li>`,
    );
    page(
      response,
      "Fake Google",
      `<form action="/control" method="post">
        <p>Answers now: <strong>${mode}</strong> ${MODES.map((each) => button("mode", each, each)).join(" ")}</p>
        <h2>Spreadsheets</h2><ul>${files.join("") || "<li>None yet</li>"}</ul>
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
      json(response, 200, answer);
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
    withdraw,
    trash: (fileId) => {
      known(fileId).trashed = true;
    },
    remove: (fileId) => {
      spreadsheets.delete(known(fileId).id);
    },
    reset: () => {
      for (const each of [spreadsheets, codes, refreshTokens, accessTokens]) each.clear();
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
