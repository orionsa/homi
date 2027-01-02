import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";

import { GoogleCallError } from "./google-client";
import { MAX_TAB_BYTES, sheetReader, TabTooBigError } from "./sheet-reader";

const reader = sheetReader(
  { sheetsUrl: "https://sheets.example/v4/spreadsheets" },
  { waitsMs: [1, 1] },
);
const FILE = "f".repeat(30);

/** Stands in for the network and keeps what was sent. */
function answering(...answers: { status: number; body: unknown }[]) {
  const sent: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    sent.push({ url, init });
    const { status, body } = answers[Math.min(sent.length, answers.length) - 1]!;
    return new Response(JSON.stringify(body), { status });
  });
  return sent;
}
afterEach(() => vi.unstubAllGlobals());

describe("the sheet reader", () => {
  it("015 AC-7.5 the sheet reader sends only GET requests", async () => {
    const tabs = {
      status: 200,
      body: { properties: { title: "Old money" }, sheets: [{ properties: { title: "January" } }] },
    };
    const sent = answering({ status: 503, body: {} }, tabs, tabs, {
      status: 200,
      body: { sheets: [{ properties: {} }] },
    });
    // Everything it can do, so a new ability has to be added here.
    const abilities = {
      listTabs: () => reader.listTabs("made-up-access", FILE),
      readTab: () => reader.readTab("made-up-access", FILE, 0),
    };
    expect(Object.keys(reader)).toEqual(Object.keys(abilities));
    for (const use of Object.values(abilities)) await use();

    expect(sent).toHaveLength(4);
    for (const { url, init } of sent) {
      expect(init.method).toBe("GET");
      expect(init.body).toBeUndefined();
      expect(new URL(url).pathname).toBe(`/v4/spreadsheets/${FILE}`);
    }
    // Nor does its code know another way.
    const code = readFileSync("src/modules/google/client/sheet-reader.ts", "utf8");
    expect(code.match(/\bsend\(/g)).toHaveLength(1);
    expect(code.match(/method: "(\w+)"/g)).toEqual(['method: "GET"']);
    expect(code).not.toMatch(/\bfetch\(|batchUpdate|from "\.\/http"/);
  });

  it("offers ordinary tabs in their order, and marks the hidden ones", async () => {
    answering({
      status: 200,
      body: {
        properties: { title: "Old money" },
        // Google leaves out a zero id and a false "hidden".
        sheets: [
          { properties: { title: "January", sheetType: "GRID" } },
          { properties: { sheetId: 7, title: "A chart", sheetType: "OBJECT" } },
          { properties: { sheetId: 9, title: "Lists", sheetType: "GRID", hidden: true } },
        ],
      },
    });
    expect(await reader.listTabs("made-up-access", FILE)).toEqual({
      name: "Old money",
      tabs: [
        { id: 0, title: "January", hidden: false },
        { id: 9, title: "Lists", hidden: true },
      ],
    });
  });

  it("015 AC-7.3 ended access, a deleted file and a busy Google are told apart", async () => {
    for (const [status, kind] of [
      [401, "access_lost"],
      [404, "gone"],
      [500, "temporary"],
    ] as const) {
      answering({ status, body: { error: { message: "made-up message" } } });
      const error = await reader.listTabs("made-up-access", FILE).catch((reason) => reason);
      expect(error).toBeInstanceOf(GoogleCallError);
      expect(error.kind).toBe(kind);
      // Neither the token, the file nor Google's words are in it.
      expect(`${error.stack} ${JSON.stringify(error)}`).not.toMatch(/made-up|ffff/);
    }
  });

  const names = {
    status: 200,
    body: {
      properties: { title: "Old money" },
      sheets: [
        { properties: { title: "January" } },
        { properties: { sheetId: 7, title: "Dana's tab" } },
      ],
    },
  };
  const cells = (rowData: unknown, sheetId = 7, more = {}) => ({
    status: 200,
    body: { sheets: [{ properties: { sheetId }, data: [{ rowData }], ...more }] },
  });

  it("reads one tab: what each cell shows, its number, and whether it's a date", async () => {
    const sent = answering(
      names,
      cells(
        [
          { values: [{ formattedValue: "Date" }, {}, { formattedValue: "Amount" }, {}] },
          {
            values: [
              {
                formattedValue: "14/01/2026",
                effectiveValue: { numberValue: 46036 },
                effectiveFormat: { numberFormat: { type: "DATE" } },
              },
              { formattedValue: "  " },
              {
                formattedValue: "₪319",
                effectiveValue: { numberValue: 319.33 },
                effectiveFormat: { numberFormat: { type: "CURRENCY" } },
              },
            ],
          },
          {
            values: [{ formattedValue: "#REF!", effectiveValue: { errorValue: { type: "REF" } } }],
          },
          {},
          { values: [{}, {}] },
        ],
        7,
        { merges: [{ endRowIndex: 2, startColumnIndex: 1, endColumnIndex: 2 }] },
      ),
    );
    expect(await reader.readTab("made-up-access", FILE, 7)).toEqual({
      rows: [
        [{ text: "Date", kind: "text" }, null, { text: "Amount", kind: "text" }],
        [
          { text: "14/01/2026", number: 46036, kind: "date" },
          null,
          { text: "₪319", number: 319.33, kind: "number" },
        ],
        [{ text: "#REF!", kind: "error" }],
      ],
      merges: [{ top: 0, bottom: 2, left: 1, right: 2 }],
    });
    const asked = new URL(sent[1]!.url).searchParams;
    expect(asked.get("ranges")).toBe("'Dana''s tab'");
    // Only what the import needs: no formulas, notes or what was typed.
    expect(asked.get("fields")).toBe(
      "sheets(properties(sheetId),merges,data(rowData(values(formattedValue,effectiveValue(numberValue,errorValue),effectiveFormat(numberFormat(type))))))",
    );
  });

  it("refuses a tab that's too big, instead of leaving rows out", async () => {
    const row = { values: [{ formattedValue: "a".repeat(1_000) }] };
    answering(names, cells(Array(Math.ceil(MAX_TAB_BYTES / 1_000)).fill(row)));
    await expect(reader.readTab("made-up-access", FILE, 7)).rejects.toThrow(TabTooBigError);
  });

  it("a tab that's gone, or that took another's name meanwhile, isn't read", async () => {
    answering(names);
    await expect(reader.readTab("made-up-access", FILE, 99)).rejects.toMatchObject({
      kind: "gone",
    });
    answering(names, cells([], 8));
    await expect(reader.readTab("made-up-access", FILE, 7)).rejects.toMatchObject({
      kind: "temporary",
    });
  });
});
