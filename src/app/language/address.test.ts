import { describe, expect, it } from "vitest";

import { pageAddress } from "./address";

describe("language switch", () => {
  it("004 AC-4.1 reloads the same page, keeping only same-site sign-in returns", () => {
    expect(pageAddress("welcome")).toBe("/");
    expect(pageAddress("privacy")).toBe("/privacy");
    expect(pageAddress("terms")).toBe("/terms");
    expect(pageAddress("sign-in")).toBe("/sign-in");
    expect(pageAddress("sign-in", "/profile?tab=1")).toBe("/sign-in?next=%2Fprofile%3Ftab%3D1");
    expect(pageAddress("sign-in", "https://evil.example")).toBe("/sign-in");
  });
});
