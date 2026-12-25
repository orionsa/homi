import { createHash } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { GoogleCallError } from "@/modules/google/client/google-client";
import { httpGoogleClient } from "@/modules/google/client/http";
import { googleSettings } from "@/modules/google/client/settings";
import type { Tab, Workbook } from "@/modules/google/rules/workbook";

import { startFakeGoogle, type FakeGoogle } from "../fakes/google-server";

/**
 * Homi's calls to Google (spec 011, T005; research R5, R9), over HTTP against
 * the fake Google. No database: it's here because it starts a server.
 */

const REDIRECT = "http://localhost:3000/google/callback";
const VERIFIER = "v".repeat(43);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");
const DANA = "dana.drive@example.com";
const NOAM = "noam.drive@example.com";

let fake: FakeGoogle;
beforeAll(async () => {
  fake = await startFakeGoogle();
});
beforeEach(() => fake.reset());
afterAll(() => fake.close());

const settings = () =>
  googleSettings({
    GOOGLE_DRIVE_CLIENT_ID: "fake-client",
    GOOGLE_DRIVE_CLIENT_SECRET: "fake-client-secret",
    GOOGLE_TOKEN_KEY: Buffer.alloc(32, 1).toString("base64"),
    GOOGLE_ACCOUNTS_URL: fake.url,
    GOOGLE_API_URL: `${fake.url}/`,
  })!;
/** The real client, with short waits between its tries. */
const client = (timeLimitMs?: number) =>
  httpGoogleClient(settings(), { waitsMs: [5, 10], ...(timeLimitMs ? { timeLimitMs } : {}) });

const grantOf = (email = DANA, files = true) =>
  client().exchangeCode(
    fake.issueCode({ email, redirectUri: REDIRECT, challenge: CHALLENGE, files }),
    VERIFIER,
    REDIRECT,
  );
const accessOf = async (email = DANA) => client().accessToken((await grantOf(email)).refreshToken);

const tab = (marker: Tab["marker"], title: string, text: string): Tab => ({
  marker,
  title,
  rows: [[{ kind: "text", text }]],
});
const workbook = (text = "first", more: Tab[] = []): Workbook => ({
  name: "Homi – Our house – money",
  rightToLeft: true,
  tabs: [
    tab("about", "About", text),
    tab("overview", "Overview", text),
    tab("month:2026-03", "March 2026", text),
    ...more,
  ],
});
const failureOf = async (call: Promise<unknown>) => {
  const error = await call.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(GoogleCallError);
  const { kind, code } = error as GoogleCallError;
  return { kind, code };
};
const tabsOf = (fileId: string) =>
  fake.spreadsheets.get(fileId)!.tabs.map(({ title, rows }) => {
    const value = rows[0]?.[0]?.userEnteredValue;
    return [title, value && "stringValue" in value ? value.stringValue : null];
  });

describe("permission", () => {
  it("a code becomes the account's address and a lasting token", async () => {
    const grant = await grantOf();
    expect(grant).toMatchObject({ email: DANA, filesAllowed: true });
    expect(await client().accessToken(grant.refreshToken)).not.toBe(grant.refreshToken);
  });

  it("says when the Drive permission was left out", async () => {
    expect((await grantOf(DANA, false)).filesAllowed).toBe(false);
  });

  it("a code works once, with its own verifier and return address", async () => {
    const code = () => fake.issueCode({ email: DANA, redirectUri: REDIRECT, challenge: CHALLENGE });
    const refused = { kind: "access_lost", code: "invalid_grant" };
    const used = code();
    await client().exchangeCode(used, VERIFIER, REDIRECT);
    expect(await failureOf(client().exchangeCode(used, VERIFIER, REDIRECT))).toEqual(refused);
    expect(await failureOf(client().exchangeCode(code(), "other", REDIRECT))).toEqual(refused);
    expect(
      await failureOf(client().exchangeCode(code(), VERIFIER, "http://localhost:3000/other")),
    ).toEqual({ kind: "temporary", code: "redirect_uri_mismatch" });
  });

  it("access taken away is access_lost, with the lasting token and with a fresh one", async () => {
    const { refreshToken } = await grantOf();
    const access = await client().accessToken(refreshToken);
    fake.withdraw(DANA);
    expect(await failureOf(client().accessToken(refreshToken))).toEqual({
      kind: "access_lost",
      code: "invalid_grant",
    });
    expect(await failureOf(client().createSpreadsheet(access, workbook()))).toEqual({
      kind: "access_lost",
      code: "auth_error",
    });
  });
});

describe("spreadsheets", () => {
  it("makes a spreadsheet with every tab in one call", async () => {
    const access = await accessOf();
    fake.calls.length = 0;
    const { fileId } = await client().createSpreadsheet(access, workbook());
    expect(fake.calls).toEqual(["POST /v4/spreadsheets"]);
    expect(fake.spreadsheets.get(fileId)).toMatchObject({
      title: "Homi – Our house – money",
      owner: DANA,
      trashed: false,
    });
    expect(tabsOf(fileId)).toEqual([
      ["About", "first"],
      ["Overview", "first"],
      ["March 2026", "first"],
    ]);
  });

  it("011 AC-3.4 replaces Homi's tabs in one write, found by their marker, and keeps the adult's own", async () => {
    const access = await accessOf();
    const { fileId } = await client().createSpreadsheet(access, workbook());
    const file = fake.spreadsheets.get(fileId)!;
    // The adult renamed one of Homi's tabs, and made a tab with Homi's name.
    file.tabs[2]!.title = "Our March";
    const own = { ...file.tabs[0]!, sheetId: 0, title: "April 2026", metadata: [] };
    file.tabs.push(own);
    fake.calls.length = 0;

    for (const text of ["second", "third"]) {
      const april = tab("month:2026-04", "April 2026", text);
      await client().replaceHomiTabs(access, fileId, workbook(text, [april]));
      expect(tabsOf(fileId)).toEqual([
        ["About", text],
        ["Overview", text],
        ["March 2026", text],
        ["April 2026 (2)", text],
        ["April 2026", "first"],
      ]);
      // The same tabs, not new ones: the adult's formulas still point at them.
      expect(file.tabs.slice(0, 3).map((each) => each.sheetId)).toEqual([1, 2, 3]);
    }
    expect(file.tabs.at(-1)).toEqual(own);
    expect(file.tabs.filter((each) => each.metadata.length === 1)).toHaveLength(4);
    expect(fake.calls).toHaveLength(4);
  });

  it("a write Google refuses leaves the old tabs whole", async () => {
    const access = await accessOf();
    const { fileId } = await client().createSpreadsheet(access, workbook());
    // A tab without a name is refused, after others were already added.
    const broken = workbook("second");
    broken.tabs[2] = { ...broken.tabs[2]!, title: "" };
    expect(await failureOf(client().replaceHomiTabs(access, fileId, broken))).toEqual({
      kind: "temporary",
      code: "bad_request",
    });
    expect(tabsOf(fileId).map(([, text]) => text)).toEqual(["first", "first", "first"]);
  });

  it("knows a file that's there, in the trash, gone, or someone else's", async () => {
    const access = await accessOf();
    const { fileId } = await client().createSpreadsheet(access, workbook());
    expect(await client().fileState(access, fileId)).toBe("present");
    await client().trash(access, fileId);
    expect(await client().fileState(access, fileId)).toBe("trashed");
    expect(await client().fileState(await accessOf(NOAM), fileId)).toBe("gone");
    fake.remove(fileId);
    expect(await client().fileState(access, fileId)).toBe("gone");
    expect(await failureOf(client().replaceHomiTabs(access, fileId, workbook()))).toEqual({
      kind: "gone",
      code: "not_found",
    });
  });
});

describe("when Google can't", () => {
  it.each([429, 500, 503])("a %i is tried twice more, then is temporary", async (status) => {
    const access = await accessOf();
    const { fileId } = await client().createSpreadsheet(access, workbook());
    fake.calls.length = 0;
    fake.failNext({ status }, { status });
    expect(await client().fileState(access, fileId)).toBe("present");
    expect(fake.calls).toHaveLength(3);

    fake.calls.length = 0;
    fake.failNext({ status }, { status }, { status });
    expect(await failureOf(client().fileState(access, fileId))).toEqual({
      kind: "temporary",
      code: "backend_error",
    });
    expect(fake.calls).toHaveLength(3);
  });

  it("never makes two spreadsheets: a new one is tried again only when nothing was made", async () => {
    const access = await accessOf();
    for (const status of [429, 503]) {
      fake.failNext({ status });
      await client().createSpreadsheet(access, workbook());
    }
    expect(fake.spreadsheets.size).toBe(2);
    // Made, but the answer got lost.
    fake.failNext({ status: 502, afterDoing: true });
    expect((await failureOf(client().createSpreadsheet(access, workbook()))).kind).toBe(
      "temporary",
    );
    expect(fake.spreadsheets.size).toBe(3);
  });

  it("a refresh that worked but answered with an error is tried again and counts as done", async () => {
    const access = await accessOf();
    const { fileId } = await client().createSpreadsheet(access, workbook());
    const april = tab("month:2026-04", "April 2026", "second");
    // The look at the tabs works; the write does its work and then fails.
    fake.failNext({ status: 503 }, { status: 500 });
    await client().replaceHomiTabs(access, fileId, workbook("second", [april]));
    fake.setMode("ok");
    fake.failNextWrite({ status: 500, afterDoing: true });
    await client().replaceHomiTabs(access, fileId, workbook("third", [april]));
    expect(tabsOf(fileId)).toEqual([
      ["About", "third"],
      ["Overview", "third"],
      ["March 2026", "third"],
      ["April 2026", "second"],
    ]);
  });

  it("a refusal isn't tried again", async () => {
    const access = await accessOf();
    fake.calls.length = 0;
    fake.failNext({ status: 403, reason: "insufficientPermissions" });
    expect(await failureOf(client().fileState(access, "file"))).toEqual({
      kind: "access_lost",
      code: "insufficient_permissions",
    });
    expect(fake.calls).toHaveLength(1);
  });

  it.each([
    ["storageQuotaExceeded", "storage_quota_exceeded"],
    ["userRateLimitExceeded", "user_rate_limit_exceeded"],
    ["SERVICE_DISABLED", "service_disabled"],
    ["somethingNew", "something_new"],
    [null, "http_403"],
  ])("a 403 for %s is temporary: the person's access is fine", async (reason, code) => {
    const access = await accessOf();
    fake.failNext({ status: 403, reason });
    expect(await failureOf(client().createSpreadsheet(access, workbook()))).toEqual({
      kind: "temporary",
      code,
    });
  });

  it("a 403 about one file means the file is gone, not the person's access", async () => {
    const access = await accessOf();
    const { fileId } = await client().createSpreadsheet(access, workbook());
    fake.failNext({ status: 403, reason: "appNotAuthorizedToFile" });
    expect((await failureOf(client().trash(access, fileId))).kind).toBe("gone");
  });

  it("a slow answer is given up on at the time limit, and not tried again", async () => {
    const access = await accessOf();
    fake.calls.length = 0;
    fake.setMode("slow");
    expect(await failureOf(client(100).fileState(access, "file"))).toEqual({
      kind: "temporary",
      code: "timeout",
    });
    expect(fake.calls).toHaveLength(1);
  });

  it("no answer at all is temporary", async () => {
    const nowhere = { ...settings(), filesUrl: "http://127.0.0.1:1/files" };
    expect(await failureOf(httpGoogleClient(nowhere).fileState("token", "file"))).toEqual({
      kind: "temporary",
      code: "network",
    });
  });
});

describe("the settings", () => {
  it("without them there's no Google, and by default the addresses are Google's own", () => {
    expect(googleSettings({} as Parameters<typeof googleSettings>[0])).toBeNull();
    const { consentUrl, tokenUrl, sheetsUrl, filesUrl } = googleSettings({
      GOOGLE_DRIVE_CLIENT_ID: "id",
      GOOGLE_DRIVE_CLIENT_SECRET: "secret",
      GOOGLE_TOKEN_KEY: Buffer.alloc(32, 1).toString("base64"),
      GOOGLE_ACCOUNTS_URL: undefined,
      GOOGLE_API_URL: undefined,
    })!;
    expect([consentUrl, tokenUrl, sheetsUrl, filesUrl]).toEqual([
      "https://accounts.google.com/o/oauth2/v2/auth",
      "https://oauth2.googleapis.com/token",
      "https://sheets.googleapis.com/v4/spreadsheets",
      "https://www.googleapis.com/drive/v3/files",
    ]);
  });
});
