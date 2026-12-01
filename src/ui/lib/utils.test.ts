import { describe, expect, it } from "vitest";

import { cn } from "./utils";

describe("cn", () => {
  it("keeps our text sizes next to text colours", () => {
    expect(cn("text-title text-foreground")).toBe("text-title text-foreground");
    expect(cn("text-label font-medium text-accent-foreground")).toBe(
      "text-label font-medium text-accent-foreground",
    );
  });

  it("lets a later class of the same kind win", () => {
    expect(cn("p-2", "p-4")).toBe("p-4");
    expect(cn("text-body", "text-caption")).toBe("text-caption");
    expect(cn("text-foreground", "text-danger")).toBe("text-danger");
  });
});
