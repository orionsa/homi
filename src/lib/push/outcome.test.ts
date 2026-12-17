import { describe, expect, it } from "vitest";

import { outcomeOf } from "./outcome";

describe("what a push service's answer means", () => {
  it("accepted, gone, try later, or refused for good", () => {
    expect(outcomeOf(201)).toEqual({ kind: "sent" });
    expect(outcomeOf(404).kind).toBe("gone");
    expect(outcomeOf(410).kind).toBe("gone");
    expect(outcomeOf(429).kind).toBe("retry");
    expect(outcomeOf(503).kind).toBe("retry");
    expect(outcomeOf(null)).toEqual({ kind: "retry", error: "no answer" });
    expect(outcomeOf(400)).toEqual({ kind: "failed", error: "400 refused" });
    expect(outcomeOf(413).kind).toBe("failed");
  });
});
