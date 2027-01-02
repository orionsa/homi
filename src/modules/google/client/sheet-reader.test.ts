import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";

import { GoogleCallError } from "./google-client";
import { sheetReader } from "./sheet-reader";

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
    const sent = answering(
      { status: 503, body: {} },
      { status: 200, body: { properties: { title: "Old money" }, sheets: [] } },
    );
    // Everything it can do, so a new ability has to be added here.
    const abilities = { listTabs: () => reader.listTabs("made-up-access", FILE) };
    expect(Object.keys(reader)).toEqual(Object.keys(abilities));
    for (const use of Object.values(abilities)) await use();

    expect(sent).toHaveLength(2);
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
});
