import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { houseChannels, LINGER_MS, type OpenChannel } from "./house-channels";

/** A stand-in for Supabase: records what was opened and lets the test send messages. */
function fakeRealtime() {
  const opened: {
    houseId: string;
    send: (payload: unknown) => void;
    join: () => void;
    closed: boolean;
  }[] = [];
  const open: OpenChannel = (houseId, { onMessage, onJoined }) => {
    const channel = { houseId, send: onMessage, join: onJoined, closed: false };
    opened.push(channel);
    return { close: () => (channel.closed = true) };
  };
  return { open, opened };
}

const listener = () => ({ onMessage: vi.fn(), onJoined: vi.fn() });

describe("005 AC-1.6 one live channel per house, shared by the screens", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("005 AC-1.6 moving from Shopping to a list keeps one channel, and the list hears the changes", () => {
    const realtime = fakeRealtime();
    const channels = houseChannels(realtime.open);
    const shopping = listener();
    const stopShopping = channels.listen("house-a", shopping);
    realtime.opened[0]!.join();
    // The screen changes: Shopping stops listening, then the list starts.
    stopShopping();
    const list = listener();
    channels.listen("house-a", list);
    vi.advanceTimersByTime(LINGER_MS * 2);
    expect(realtime.opened).toHaveLength(1);
    expect(realtime.opened[0]!.closed).toBe(false);
    realtime.opened[0]!.send({ list_id: "l1" });
    expect(list.onMessage).toHaveBeenCalledWith({ list_id: "l1" });
    expect(shopping.onMessage).not.toHaveBeenCalled();
  });

  it("005 AC-1.6 the channel closes a moment after the last screen leaves", () => {
    const realtime = fakeRealtime();
    const channels = houseChannels(realtime.open);
    const stopOne = channels.listen("house-a", listener());
    const stopTwo = channels.listen("house-a", listener());
    stopOne();
    stopTwo();
    stopTwo();
    expect(realtime.opened[0]!.closed).toBe(false);
    vi.advanceTimersByTime(LINGER_MS);
    expect(realtime.opened[0]!.closed).toBe(true);
    // Listening again opens a new one.
    channels.listen("house-a", listener());
    expect(realtime.opened).toHaveLength(2);
    expect(realtime.opened[1]!.closed).toBe(false);
  });

  it("005 AC-1.6 every join tells every screen, the first too (changes before it may be missed)", () => {
    const realtime = fakeRealtime();
    const channels = houseChannels(realtime.open);
    const screen = listener();
    channels.listen("house-a", screen);
    realtime.opened[0]!.join();
    expect(screen.onJoined).toHaveBeenLastCalledWith(false);
    realtime.opened[0]!.join();
    expect(screen.onJoined).toHaveBeenCalledTimes(2);
    expect(screen.onJoined).toHaveBeenLastCalledWith(true);
  });

  it("005 AC-6.1 a screen that starts listening after the first join hears the next one as a reconnect", () => {
    const realtime = fakeRealtime();
    const channels = houseChannels(realtime.open);
    channels.listen("house-a", listener());
    realtime.opened[0]!.join();
    const home = listener();
    channels.listen("house-a", home);
    expect(home.onJoined).not.toHaveBeenCalled();
    realtime.opened[0]!.join();
    expect(home.onJoined).toHaveBeenCalledWith(true);
  });

  it("005 AC-1.6 each house has its own channel", () => {
    const realtime = fakeRealtime();
    const channels = houseChannels(realtime.open);
    const inA = listener();
    const inB = listener();
    channels.listen("house-a", inA);
    channels.listen("house-b", inB);
    expect(realtime.opened.map((channel) => channel.houseId)).toEqual(["house-a", "house-b"]);
    realtime.opened[0]!.send({ list_id: "l1" });
    expect(inA.onMessage).toHaveBeenCalledTimes(1);
    expect(inB.onMessage).not.toHaveBeenCalled();
  });
});
