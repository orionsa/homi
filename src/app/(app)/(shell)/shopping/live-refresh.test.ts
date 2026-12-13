import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { combineBursts, isForScreen, REFRESH_EVERY_MS } from "./live-refresh";

describe("005 AC-1.6 live updates on a shopping screen", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("005 AC-1.6 a burst of changes makes one refresh at once and one at the end", () => {
    const refresh = vi.fn();
    const { request } = combineBursts(refresh);
    request();
    expect(refresh).toHaveBeenCalledTimes(1);
    // Ten more changes within the half second: one refresh when it's up.
    for (let i = 0; i < 10; i += 1) request();
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(REFRESH_EVERY_MS);
    expect(refresh).toHaveBeenCalledTimes(2);
    // Quiet afterwards: nothing more.
    vi.advanceTimersByTime(REFRESH_EVERY_MS * 4);
    expect(refresh).toHaveBeenCalledTimes(2);
    // A change after the quiet time refreshes at once.
    request();
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it("005 AC-1.6 never refreshes more than once every 500 ms", () => {
    const refresh = vi.fn();
    const { request } = combineBursts(refresh);
    // A change every 100 ms for 3 seconds.
    for (let ms = 0; ms < 3000; ms += 100) {
      request();
      vi.advanceTimersByTime(100);
    }
    vi.advanceTimersByTime(REFRESH_EVERY_MS);
    const times = refresh.mock.calls.length;
    expect(times).toBeGreaterThanOrEqual(6);
    expect(times).toBeLessThanOrEqual(3000 / REFRESH_EVERY_MS + 1);
  });

  it("005 AC-1.6 stopping cancels a refresh still waiting", () => {
    const refresh = vi.fn();
    const { request, stop } = combineBursts(refresh);
    request();
    request();
    stop();
    vi.advanceTimersByTime(REFRESH_EVERY_MS * 2);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("005 AC-1.6 messages for other lists are ignored on a list, and all count on Shopping", () => {
    const message = { list_id: "list-a", trip_id: "trip-a", id: "realtime's own" };
    expect(isForScreen(message, "list-a")).toBe(true);
    expect(isForScreen(message, "list-b")).toBe(false);
    expect(isForScreen(message, undefined)).toBe(true);
    // Anything that isn't one of the database's messages is ignored.
    expect(isForScreen(null, undefined)).toBe(false);
    expect(isForScreen("list-a", "list-a")).toBe(false);
    expect(isForScreen({ list_id: 7 }, undefined)).toBe(false);
  });
});
