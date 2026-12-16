import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "./route";

// Spec 002, T006: the photo address. The storage rules themselves are tested
// against real Storage in tests/integration/photos.test.ts.

const released = vi.hoisted(() => ({ value: true }));
const session = vi.hoisted(() => ({ value: { id: "u1" } as { id: string } | null }));
const stored = vi.hoisted(() => ({ value: null as Blob | null }));

vi.mock("@/lib/release", () => ({ isReleased: async () => released.value }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session.value }));
vi.mock("@/lib/photos/storage", () => ({ readPhoto: async () => stored.value }));

const HOUSE = "11111111-0000-4000-8000-000000000001";
const FILE = "0f0f0f0f-0000-4000-8000-000000000009";
const get = (path: string) =>
  GET(new Request("http://x"), { params: Promise.resolve({ path: path.split("/") }) });

beforeEach(() => {
  released.value = true;
  session.value = { id: "u1" };
  stored.value = new Blob(["x"], { type: "image/webp" });
});

describe("GET /photos/[...path]", () => {
  it("serves a photo the person may see, cached privately for a year", async () => {
    const response = await get(`${HOUSE}/house/${FILE}.webp`);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/webp");
    expect(response.headers.get("Cache-Control")).toBe("private, max-age=31536000, immutable");
  });

  it("002 AC-6.2 answers not found when storage doesn't give the person the photo", async () => {
    stored.value = null;
    expect((await get(`${HOUSE}/house/${FILE}.webp`)).status).toBe(404);
  });

  it("007 AC-7.5 serves task and event photos the person may see, and not found otherwise", async () => {
    const TASK = "6a000000-0000-4000-8000-000000000001";
    expect((await get(`${HOUSE}/tasks/${TASK}/${FILE}.webp`)).status).toBe(200);
    expect((await get(`${HOUSE}/events/${TASK}/${FILE}.jpg`)).status).toBe(200);
    stored.value = null;
    expect((await get(`${HOUSE}/tasks/${TASK}/${FILE}.webp`)).status).toBe(404);
    expect((await get(`${HOUSE}/events/${TASK}/${FILE}.jpg`)).status).toBe(404);
  });

  it("answers not found for paths that aren't photos, and when signed out", async () => {
    expect((await get(`${HOUSE}/house/../secret.webp`)).status).toBe(404);
    session.value = null;
    expect((await get(`${HOUSE}/house/${FILE}.webp`)).status).toBe(404);
  });

  it("FR-027 answers not found while the houses switch is off in production", async () => {
    released.value = false;
    expect((await get(`${HOUSE}/house/${FILE}.webp`)).status).toBe(404);
  });
});
