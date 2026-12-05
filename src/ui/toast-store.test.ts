import { afterEach, describe, expect, it, vi } from "vitest";

import {
  closeToast,
  currentToasts,
  MAX_TOASTS,
  removeToast,
  subscribeToToasts,
  swipeDirectionFor,
  toast,
  toastDuration,
} from "./toast-store";

afterEach(() => {
  for (const item of currentToasts()) removeToast(item.id);
});

describe("toast()", () => {
  it("adds a neutral toast by default and tells the Toaster", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToToasts(listener);
    const id = toast({ message: "Saved" });
    unsubscribe();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(currentToasts()).toEqual([{ id, message: "Saved", tone: "neutral", open: true }]);
  });

  it("keeps the tone and an action such as Undo", () => {
    const onPress = vi.fn();
    toast({ message: "Task deleted", tone: "danger", action: { label: "Undo", onPress } });
    expect(currentToasts()[0]).toMatchObject({
      tone: "danger",
      action: { label: "Undo", onPress },
    });
  });

  it("gives every toast its own id and shows at most 3, dropping the oldest", () => {
    const ids = ["a", "b", "c", "d"].map((message) => toast({ message }));
    expect(new Set(ids).size).toBe(4);
    expect(currentToasts().map((item) => item.message)).toEqual(["b", "c", "d"]);
    expect(currentToasts()).toHaveLength(MAX_TOASTS);
  });

  it("closes, then removes, one toast without touching the others", () => {
    const first = toast({ message: "first" });
    const second = toast({ message: "second" });
    closeToast(first);
    expect(currentToasts().map((item) => [item.id, item.open])).toEqual([
      [first, false],
      [second, true],
    ]);
    removeToast(first);
    expect(currentToasts().map((item) => item.id)).toEqual([second]);
  });

  it("AC-3.6 a toast with a button stays longer, so there's time to press it", () => {
    expect(toastDuration({})).toBe(5000);
    expect(toastDuration({ action: { label: "Undo", onPress: () => undefined } })).toBe(8000);
  });

  it("AC-3.2 toasts swipe away towards the end of the line", () => {
    expect(swipeDirectionFor("ltr")).toBe("right");
    expect(swipeDirectionFor("rtl")).toBe("left");
  });
});
