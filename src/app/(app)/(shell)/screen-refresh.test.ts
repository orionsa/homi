import { describe, expect, it, vi } from "vitest";

import { refreshScreen, setScreenRefresher } from "./screen-refresh";

describe("006 AC-3.2 refreshing the screen after an undo", () => {
  it("waits for the frame's refresh to finish", async () => {
    let finish = () => {};
    setScreenRefresher(() => new Promise<void>((resolve) => (finish = resolve)));
    let done = false;
    const waiting = refreshScreen().then(() => (done = true));
    await Promise.resolve();
    expect(done).toBe(false);
    finish();
    await waiting;
    expect(done).toBe(true);
    setScreenRefresher(null);
  });

  it("never waits forever, and does nothing without a frame", async () => {
    vi.useFakeTimers();
    setScreenRefresher(() => new Promise<void>(() => {}));
    const waiting = refreshScreen(1000);
    vi.advanceTimersByTime(1000);
    await expect(waiting).resolves.toBeUndefined();
    vi.useRealTimers();
    setScreenRefresher(null);
    await expect(refreshScreen()).resolves.toBeUndefined();
  });
});
