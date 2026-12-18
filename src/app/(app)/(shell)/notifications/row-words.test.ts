import { describe, expect, it } from "vitest";

import { notificationWhen, openedHref } from "./row-words";

describe("a notification row's address", () => {
  it("008 AC-2.4 a row opens its link with ?n=, keeping the link's own query", () => {
    expect(openedHref("/tasks/abc", "n1")).toBe("/tasks/abc?from=notification&n=n1");
    expect(openedHref("/shopping/lists/x?tab=1", "n1")).toBe(
      "/shopping/lists/x?tab=1&from=notification&n=n1",
    );
    expect(openedHref("/", "n1")).toBe("/?from=notification&n=n1");
  });

  it("008 AC-2.3 when a notification happened, on the house's clocks", () => {
    expect(notificationWhen(new Date("2026-12-17T07:30:00Z"), "Asia/Jerusalem")).toBe(
      "17/12/2026 · 09:30",
    );
  });
});
