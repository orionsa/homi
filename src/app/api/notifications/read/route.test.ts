import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "./route";

// Spec 008, T008: the worker's "read" post (AC-2.6; contracts/routes.md
// `POST /api/notifications/read`). Marking itself is in
// tests/integration/notifications-list.test.ts.

const released = vi.hoisted(() => ({ value: true }));
const session = vi.hoisted(() => ({ value: { id: "u1", email: null } as object | null }));
const marked = vi.hoisted(() => ({ ids: [] as unknown[], refuse: false }));

vi.mock("@/lib/release", () => ({ isReleased: async () => released.value }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session.value }));
vi.mock("@/lib/db/transaction", () => ({
  withUserTransaction: async (_user: unknown, step: (tx: unknown) => Promise<unknown>) => step({}),
}));
vi.mock("@/modules/notifications", () => ({
  isNotificationError: (error: unknown) => error instanceof Error && error.message === "not-found",
  markRead: async (_tx: unknown, id: unknown) => {
    if (marked.refuse) throw new Error("not-found");
    marked.ids.push(id);
  },
}));

const ID = "00000000-0000-4000-8000-000000000002";

function post(body: unknown, origin: string | null = "https://homi.example") {
  const headers = new Headers({ "content-type": "application/json", host: "homi.example" });
  if (origin !== null) headers.set("origin", origin);
  return POST(
    new NextRequest("https://homi.example/api/notifications/read", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  released.value = true;
  session.value = { id: "u1", email: null };
  marked.ids = [];
  marked.refuse = false;
});

describe("POST /api/notifications/read", () => {
  it("008 AC-2.6 marks the tapped notification read", async () => {
    expect((await post({ id: ID })).status).toBe(204);
    expect(marked.ids).toEqual([ID]);
  });

  it("someone else's notification answers 404", async () => {
    marked.refuse = true;
    expect((await post({ id: ID })).status).toBe(404);
  });

  it("a cross-site request, signed out, a bad body, or notifications off are refused", async () => {
    expect((await post({ id: ID }, "https://evil.example")).status).toBe(403);
    expect((await post({ id: ID }, null)).status).toBe(403);
    expect((await post({ id: "not-an-id" })).status).toBe(400);
    session.value = null;
    expect((await post({ id: ID })).status).toBe(401);
    released.value = false;
    expect((await post({ id: ID })).status).toBe(404);
    expect(marked.ids).toEqual([]);
  });
});
