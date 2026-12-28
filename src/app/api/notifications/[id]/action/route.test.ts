import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "./route";

// Spec 008, T012: the action route's own checks (contracts/routes.md
// `POST /api/notifications/[id]/action`). What the buttons do is in
// tests/integration/notifications-actions.test.ts.

const released = vi.hoisted(() => ({ value: true }));
const session = vi.hoisted(() => ({ value: { id: "u1", email: null } as object | null }));
const outcome = vi.hoisted(() => ({
  value: { status: "done", message: "Accepted: Fix the gate" } as Record<string, unknown>,
}));
const calls = vi.hoisted(() => ({
  act: [] as unknown[][],
  sent: [] as string[],
  synced: [] as string[],
}));

vi.mock("@/lib/release", () => ({ isReleased: async () => released.value }));
vi.mock("@/lib/auth", () => ({
  getSession: async () => session.value,
  getMembership: async () => ({ house: { id: "h1" }, member: { id: "m1" } }),
}));
vi.mock("@/app/(app)/(shell)/notifications/act", () => ({
  actOnNotification: async (...args: unknown[]) => {
    calls.act.push(args);
    return outcome.value;
  },
}));
vi.mock("@/lib/calendar/sync-after", () => ({
  syncHouseCalendarsAfterResponse: (houseId: string) => calls.synced.push(houseId),
}));
vi.mock("@/lib/notifications/send-after", () => ({
  sendHouseAfterResponse: (houseId: string) => calls.sent.push(houseId),
}));

const ID = "00000000-0000-4000-8000-000000000001";

function post(body: unknown, origin: string | null = "https://homi.example", id = ID) {
  const headers = new Headers({ "content-type": "application/json", host: "homi.example" });
  if (origin !== null) headers.set("origin", origin);
  return POST(
    new NextRequest(`https://homi.example/api/notifications/${id}/action`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
}

beforeEach(() => {
  released.value = true;
  session.value = { id: "u1", email: null };
  outcome.value = { status: "done", message: "Accepted: Fix the gate" };
  calls.act = [];
  calls.sent = [];
  calls.synced = [];
});

describe("POST /api/notifications/[id]/action", () => {
  it("008 AC-3.8 does the button and answers what happened", async () => {
    const response = await post({ action: "accept" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ message: "Accepted: Fix the gate" });
    expect(calls.act).toEqual([[session.value, ID, "accept"]]);
    // What it notified goes right away.
    expect(calls.sent).toEqual(["h1"]);
    // And the calendars follow (spec 013).
    expect(calls.synced).toEqual(["h1"]);
  });

  it("008 AC-3.8 an action that no longer applies answers 409 with why", async () => {
    outcome.value = { status: "refused", message: "Someone already took this task." };
    const response = await post({ action: "take" });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ message: "Someone already took this task." });
    expect(calls.sent).toEqual([]);
    expect(calls.synced).toEqual([]);
  });

  it("another person's notification, or a button it doesn't offer, answers 404", async () => {
    outcome.value = { status: "not-found" };
    expect((await post({ action: "accept" })).status).toBe(404);
  });

  it("an address that isn't a notification's id answers 404 without looking", async () => {
    expect((await post({ action: "accept" }, "https://homi.example", "not-an-id")).status).toBe(
      404,
    );
    expect(calls.act).toEqual([]);
  });

  it("a cross-site request is refused", async () => {
    expect((await post({ action: "accept" }, "https://evil.example")).status).toBe(403);
    expect((await post({ action: "accept" }, null)).status).toBe(403);
    expect(calls.act).toEqual([]);
  });

  it("signed out answers 401", async () => {
    session.value = null;
    expect((await post({ action: "accept" })).status).toBe(401);
    expect(calls.act).toEqual([]);
  });

  it("a bad body answers 400, and with notifications off it's not found", async () => {
    expect((await post({ nothing: true })).status).toBe(400);
    released.value = false;
    expect((await post({ action: "accept" })).status).toBe(404);
    expect(calls.act).toEqual([]);
  });
});
