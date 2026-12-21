import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "./route";

// Spec 010, T013: the address that serves a document's file. The bucket's
// rules are tested against real Storage in tests/integration/documents-files.test.ts.

const released = vi.hoisted(() => ({ value: new Set(["documents", "tasks"]) }));
const session = vi.hoisted(() => ({ value: { id: "u1" } as { id: string } | null }));
const stored = vi.hoisted(() => ({ value: null as Blob | null }));
const fileName = vi.hoisted(() => ({ value: "policy.pdf" as string | null }));

vi.mock("@/lib/release", () => ({
  isReleased: async (feature: string) => released.value.has(feature),
}));
vi.mock("@/lib/auth", () => ({ getSession: async () => session.value }));
vi.mock("@/lib/db/transaction", () => ({
  withUserTransaction: async (_user: unknown, step: (tx: unknown) => unknown) => step({}),
}));
vi.mock("@/modules/documents", () => ({ fileNameOf: async () => fileName.value }));
vi.mock("@/lib/document-files/storage", () => ({ readDocumentFile: async () => stored.value }));

const HOUSE = "11111111-0000-4000-8000-000000000001";
const DOCUMENT = "6a000000-0000-4000-8000-000000000001";
const FILE = "0f0f0f0f-0000-4000-8000-000000000009";
const get = (path: string) =>
  GET(new Request("http://x"), { params: Promise.resolve({ path: path.split("/") }) });

beforeEach(() => {
  released.value = new Set(["documents", "tasks"]);
  session.value = { id: "u1" };
  stored.value = new Blob(["%PDF-"], { type: "application/pdf" });
  fileName.value = "פוליסה.pdf";
});

describe("GET /document-files/[...path]", () => {
  it("010 AC-8.2 serves a PDF inline in a sandbox, by its name, cached privately", async () => {
    const response = await get(`${HOUSE}/documents/${DOCUMENT}/${FILE}.pdf`);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Cache-Control")).toBe("private, max-age=31536000, immutable");
    expect(response.headers.get("Content-Security-Policy")).toBe("sandbox");
    expect(response.headers.get("Content-Disposition")).toBe(
      `inline; filename*=UTF-8''${encodeURIComponent("פוליסה.pdf")}`,
    );
  });

  it("escapes ' ( ) * in the file name, which encodeURIComponent leaves", async () => {
    fileName.value = "Dana's policy (2027)*.pdf";
    const response = await get(`${HOUSE}/documents/${DOCUMENT}/${FILE}.pdf`);
    expect(response.headers.get("Content-Disposition")).toBe(
      "inline; filename*=UTF-8''Dana%27s%20policy%20%282027%29%2A.pdf",
    );
  });

  it("serves a photo without the PDF's extra headers", async () => {
    stored.value = new Blob(["x"], { type: "image/webp" });
    const response = await get(`${HOUSE}/documents/${DOCUMENT}/${FILE}.webp`);
    expect(response.headers.get("Content-Type")).toBe("image/webp");
    expect(response.headers.get("Content-Disposition")).toBeNull();
  });

  it("010 AC-8.1 answers not found when it isn't a live document's current file the person may see", async () => {
    fileName.value = null;
    expect((await get(`${HOUSE}/documents/${DOCUMENT}/${FILE}.pdf`)).status).toBe(404);
    fileName.value = "policy.pdf";
    stored.value = null;
    expect((await get(`${HOUSE}/documents/${DOCUMENT}/${FILE}.pdf`)).status).toBe(404);
  });

  it("answers not found for other paths, signed out, or while documents or tasks are off", async () => {
    expect((await get(`${HOUSE}/documents/../secret.pdf`)).status).toBe(404);
    expect((await get(`${HOUSE}/house/${FILE}.webp`)).status).toBe(404);
    session.value = null;
    expect((await get(`${HOUSE}/documents/${DOCUMENT}/${FILE}.pdf`)).status).toBe(404);
    session.value = { id: "u1" };
    released.value = new Set(["tasks"]);
    expect((await get(`${HOUSE}/documents/${DOCUMENT}/${FILE}.pdf`)).status).toBe(404);
    released.value = new Set(["documents"]);
    expect((await get(`${HOUSE}/documents/${DOCUMENT}/${FILE}.pdf`)).status).toBe(404);
  });
});
