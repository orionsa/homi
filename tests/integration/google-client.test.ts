import { createHash } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { describeError, log } from "@/lib/log";

import { GoogleCallError } from "@/modules/google/client/google-client";
import { httpGoogleClient } from "@/modules/google/client/http";
import { sheetReader } from "@/modules/google/client/sheet-reader";
import { googleSettings } from "@/modules/google/client/settings";
import type { CalendarEntry } from "@/modules/google/rules/calendar-entry";
import type { Tab, Workbook } from "@/modules/google/rules/workbook";

import { FAKE_MESSAGE, startFakeGoogle, type FakeGoogle } from "../fakes/google-server";

/**
 * Homi's calls to Google (spec 011, T005, research R5, R9; spec 013, T004,
 * research R5, R7), over HTTP against the fake Google. No database: it's here because it starts a server.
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
    expect(grant).toMatchObject({ email: DANA, allowed: true });
    expect(await client().accessToken(grant.refreshToken)).not.toBe(grant.refreshToken);
  });

  it("says when the Drive permission was left out", async () => {
    expect((await grantOf(DANA, false)).allowed).toBe(false);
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

describe("calendars (spec 013)", () => {
  const ISRAEL = "Asia/Jerusalem";
  const calendarGrant = (email = DANA, allowed = true) =>
    client().exchangeCode(
      fake.issueCode({
        email,
        redirectUri: REDIRECT,
        challenge: CHALLENGE,
        files: false,
        calendar: allowed,
      }),
      VERIFIER,
      REDIRECT,
      "calendar",
    );
  const calendarAccess = async (email = DANA) =>
    client().accessToken((await calendarGrant(email)).refreshToken);
  const entry = (id = "a1".repeat(16), summary = "Dentist"): CalendarEntry => ({
    id,
    status: "confirmed",
    summary,
    description: "https://homi.example/tasks/1",
    start: { dateTime: "2027-03-09T14:00:00.000Z", timeZone: ISRAEL },
    end: { dateTime: "2027-03-09T15:00:00.000Z", timeZone: ISRAEL },
    transparency: "opaque",
    reminders: { useDefault: false, overrides: [] },
  });
  /** An access token and a new calendar. */
  const withCalendar = async () => {
    const access = await calendarAccess();
    const { calendarId } = await client().createCalendar(access, ISRAEL);
    fake.calls.length = 0;
    return { access, calendarId, entries: fake.calendars.get(calendarId)!.entries };
  };

  it("says whether the calendar permission was given, and each permission opens only its own", async () => {
    expect((await calendarGrant()).allowed).toBe(true);
    expect((await calendarGrant(DANA, false)).allowed).toBe(false);
    // The export's permission isn't the calendar's, nor the other way round.
    const refused = { kind: "access_lost", code: "access_token_scope_insufficient" };
    expect(await failureOf(client().createCalendar(await accessOf(), ISRAEL))).toEqual(refused);
    expect(await failureOf(client().createSpreadsheet(await calendarAccess(), workbook()))).toEqual(
      refused,
    );
  });

  it("makes a calendar called Homi, finds it, and removes it once or twice", async () => {
    const { access, calendarId } = await withCalendar();
    expect(fake.calendars.get(calendarId)).toMatchObject({
      summary: "Homi",
      timeZone: ISRAEL,
      owner: DANA,
    });
    expect(await client().calendarExists(access, calendarId)).toBe(true);
    // Someone else's account doesn't see it.
    expect(await client().calendarExists(await calendarAccess(NOAM), calendarId)).toBe(false);
    await client().deleteCalendar(access, calendarId);
    expect(await client().calendarExists(access, calendarId)).toBe(false);
    await client().deleteCalendar(access, calendarId);
    expect(fake.calendars.size).toBe(0);
  });

  it("adds, replaces and removes an entry, and tells nobody by email", async () => {
    const { access, calendarId, entries } = await withCalendar();
    expect(await client().insertEntry(access, calendarId, entry())).toBe("done");
    // The fake refuses any write without sendUpdates=none, and any field Homi may not send.
    expect(entries.get(entry().id)).toEqual({ ...entry(), madeBy: "homi" });
    expect(await client().replaceEntry(access, calendarId, entry(entry().id, "Doctor"))).toBe(
      "done",
    );
    expect(entries.get(entry().id)!.summary).toBe("Doctor");
    expect(await client().deleteEntry(access, calendarId, entry().id)).toBe("done");
    expect(entries.get(entry().id)!.status).toBe("cancelled");
    // Already gone, or never there, is an answer too.
    expect(await client().deleteEntry(access, calendarId, entry().id)).toBe("missing");
    expect(await client().deleteEntry(access, calendarId, "b2".repeat(16))).toBe("missing");
  });

  it("an id that's taken is an answer, so a lost answer never makes a second entry", async () => {
    const { access, calendarId, entries } = await withCalendar();
    // Google did the work, and answered with an error: the try after it finds the entry.
    fake.failNext({ status: 500, afterDoing: true });
    expect(await client().insertEntry(access, calendarId, entry())).toBe("already_exists");
    // Google did the work, and the answer never came.
    fake.setMode("losing");
    const other = entry("c3".repeat(16));
    expect(await failureOf(client().insertEntry(access, calendarId, other))).toEqual({
      kind: "temporary",
      code: "network",
    });
    fake.setMode("ok");
    expect(await client().insertEntry(access, calendarId, other)).toBe("already_exists");
    expect(entries.size).toBe(2);
  });

  it("an update brings a deleted entry back, or says it's missing when Google won't", async () => {
    const { access, calendarId, entries } = await withCalendar();
    await client().insertEntry(access, calendarId, entry());
    const { id } = entry();
    fake.deleteEntry(calendarId, id);
    expect(await client().replaceEntry(access, calendarId, entry())).toBe("done");
    expect(entries.get(id)!.status).toBe("confirmed");

    for (const answer of ["refuses", "stays_cancelled"] as const) {
      fake.deleteEntry(calendarId, id);
      fake.setRestoring(answer);
      expect(await client().replaceEntry(access, calendarId, entry()), answer).toBe("missing");
    }
    fake.failNext({ status: 410, reason: "deleted" });
    expect(await client().replaceEntry(access, calendarId, entry())).toBe("missing");
    expect(await client().replaceEntry(access, calendarId, entry("d4".repeat(16)))).toBe("missing");
  });

  it("in a calendar that was deleted, adding an entry says it's gone", async () => {
    const { access, calendarId } = await withCalendar();
    fake.deleteCalendar(calendarId);
    expect(await failureOf(client().insertEntry(access, calendarId, entry()))).toEqual({
      kind: "gone",
      code: "not_found",
    });
    expect(await client().replaceEntry(access, calendarId, entry())).toBe("missing");
  });

  it("making a calendar is tried again only when Google did nothing", async () => {
    const access = await calendarAccess();
    for (const status of [429, 503]) {
      fake.failNext({ status });
      await client().createCalendar(access, ISRAEL);
    }
    expect(fake.calendars.size).toBe(2);
    fake.failNext({ status: 500, afterDoing: true });
    expect(await failureOf(client().createCalendar(access, ISRAEL))).toEqual({
      kind: "temporary",
      code: "backend_error",
    });
    expect(fake.calendars.size).toBe(3);
  });

  it("everything else is tried again when Google is busy, then is temporary", async () => {
    const { access, calendarId } = await withCalendar();
    const calls = [
      () => client().calendarExists(access, calendarId),
      () => client().insertEntry(access, calendarId, entry()),
      () => client().replaceEntry(access, calendarId, entry()),
      () => client().deleteEntry(access, calendarId, entry().id),
      () => client().deleteCalendar(access, calendarId),
    ];
    for (const call of calls) {
      fake.calls.length = 0;
      fake.failNext({ status: 429 }, { status: 503 }, { status: 500 });
      expect(await failureOf(call())).toEqual({ kind: "temporary", code: "backend_error" });
      expect(fake.calls).toHaveLength(3);
      fake.failNext({ status: 429 }, { status: 503 });
      await call();
    }
  });

  it.each([
    ["insufficientPermissions", "access_lost"],
    ["ACCESS_TOKEN_SCOPE_INSUFFICIENT", "access_lost"],
    ["rateLimitExceeded", "temporary"],
    ["quotaExceeded", "temporary"],
    ["accessNotConfigured", "temporary"],
    [null, "temporary"],
  ])("a 403 for %s is %s", async (reason, kind) => {
    const { access, calendarId } = await withCalendar();
    fake.failNext({ status: 403, reason });
    expect((await failureOf(client().insertEntry(access, calendarId, entry()))).kind).toBe(kind);
  });

  it("access taken away is access_lost, and a slow answer is given up on", async () => {
    const { access, calendarId } = await withCalendar();
    fake.setMode("slow");
    expect(await failureOf(client(100).calendarExists(access, calendarId))).toEqual({
      kind: "temporary",
      code: "timeout",
    });
    fake.setMode("ok");
    fake.withdraw(DANA);
    expect((await failureOf(client().calendarExists(access, calendarId))).kind).toBe("access_lost");
  });

  it("013 AC-6.7 no calendar token or Google message reaches the log", async () => {
    const { access, calendarId } = await withCalendar();
    const { refreshToken } = await calendarGrant();
    const printed: string[] = [];
    const spies = (["info", "warn", "error", "log"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation((...args) => void printed.push(args.join(" "))),
    );
    const secretTitle = entry("e5".repeat(16), "Private title");
    const calls = [
      () => client().accessToken(refreshToken),
      () => client().createCalendar(access, ISRAEL),
      () => client().calendarExists(access, calendarId),
      () => client().insertEntry(access, calendarId, secretTitle),
      () => client().replaceEntry(access, calendarId, secretTitle),
      () => client().deleteEntry(access, calendarId, secretTitle.id),
      () => client().deleteCalendar(access, calendarId),
    ];
    try {
      for (const call of calls) {
        fake.failNext({ status: 403, reason: "forbidden" });
        const error = await call().then(
          () => null,
          (reason: unknown) => reason,
        );
        expect(error).toBeInstanceOf(GoogleCallError);
        log.error("Google failed", { error: describeError(error) });
        // Nor through an error printed as it is, with everything attached to it.
        printed.push(JSON.stringify(error), String((error as Error).stack));
      }
    } finally {
      spies.forEach((spy) => spy.mockRestore());
    }
    const text = printed.join("\n");
    expect(text).toContain("forbidden");
    for (const secret of [access, refreshToken, calendarId, FAKE_MESSAGE, "Private title", DANA]) {
      expect(text).not.toContain(secret);
    }
  });

  it("what a person can do in Google Calendar, on the fake", async () => {
    const { access, calendarId, entries } = await withCalendar();
    await client().insertEntry(access, calendarId, entry());
    const page = async () => (await fetch(fake.url)).text();
    expect(await page()).toContain("Dentist");
    const press = (name: string, value: string) =>
      fetch(`${fake.url}/control`, {
        method: "POST",
        body: new URLSearchParams({ [name]: value }),
      });
    await press("changeEntry", `${calendarId}|${entry().id}`);
    expect(entries.get(entry().id)!.summary).toBe("Dentist (changed in Google)");
    await press("addOwnEntry", calendarId);
    expect([...entries.values()].map((each) => each.madeBy)).toEqual(["homi", "person"]);
    await press("deleteEntry", `${calendarId}|${entry().id}`);
    expect(await page()).not.toContain("Dentist");
    await press("deleteCalendar", calendarId);
    expect(fake.calendars.size).toBe(0);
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
    const { consentUrl, tokenUrl, sheetsUrl, filesUrl, calendarsUrl } = googleSettings({
      GOOGLE_DRIVE_CLIENT_ID: "id",
      GOOGLE_DRIVE_CLIENT_SECRET: "secret",
      GOOGLE_TOKEN_KEY: Buffer.alloc(32, 1).toString("base64"),
      GOOGLE_ACCOUNTS_URL: undefined,
      GOOGLE_API_URL: undefined,
    })!;
    expect([consentUrl, tokenUrl, sheetsUrl, filesUrl, calendarsUrl]).toEqual([
      "https://accounts.google.com/o/oauth2/v2/auth",
      "https://oauth2.googleapis.com/token",
      "https://sheets.googleapis.com/v4/spreadsheets",
      "https://www.googleapis.com/drive/v3/files",
      "https://www.googleapis.com/calendar/v3/calendars",
    ]);
  });
});

describe("a visit to choose a spreadsheet (spec 015)", () => {
  const visitOf = (email = DANA, files = true) =>
    client().exchangeForVisit(
      fake.issueCode({ email, redirectUri: REDIRECT, challenge: CHALLENGE, files, short: true }),
      VERIFIER,
      REDIRECT,
    );
  const reader = () => sheetReader(settings(), { waitsMs: [5, 10] });
  const sheetOf = (owner = DANA) =>
    fake.addSpreadsheet({
      owner,
      title: "Old money 2026",
      tabs: [{ title: "January 2026" }, { title: "Chart", chart: true }],
    });

  it("015 AC-7.3 gives access of about an hour and nothing lasting", async () => {
    const visit = await visitOf();
    expect(visit).toEqual({
      accessToken: expect.stringMatching(/^fake-access-/),
      expiresAt: expect.any(Date),
      allowed: true,
    });
    const minutes = (visit.expiresAt.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(58);
    expect(minutes).toBeLessThanOrEqual(60);
    // Even if Google sends something lasting, it isn't passed on.
    const lasting = await client().exchangeForVisit(
      fake.issueCode({ email: DANA, redirectUri: REDIRECT, challenge: CHALLENGE }),
      VERIFIER,
      REDIRECT,
    );
    expect(JSON.stringify(lasting)).not.toContain("fake-refresh");
    expect((await visitOf(DANA, false)).allowed).toBe(false);
  });

  it("015 AC-1.1 only a chosen file can be read", async () => {
    const { accessToken } = await visitOf();
    const [chosen, other, noams] = [sheetOf(), sheetOf(), sheetOf(NOAM)];
    fake.choose(chosen);
    fake.choose(noams);
    expect(await reader().listTabs(accessToken, chosen)).toEqual({
      name: "Old money 2026",
      tabs: [{ id: 0, title: "January 2026", hidden: false }],
    });
    for (const closed of [other, noams]) {
      expect(await failureOf(reader().listTabs(accessToken, closed))).toMatchObject({
        kind: "gone",
      });
    }
    fake.withdraw(DANA);
    expect(await failureOf(reader().listTabs(accessToken, chosen))).toMatchObject({
      kind: "access_lost",
    });
  });
});
