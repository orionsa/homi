import { describe, expect, it } from "vitest";

import { safeNext, signInUrl } from "./safe-next";

describe("safeNext", () => {
  it("AC-1.1 keeps paths on this site, with their query", () => {
    expect(safeNext("/profile")).toBe("/profile");
    expect(safeNext("/tasks?filter=mine#top")).toBe("/tasks?filter=mine#top");
    expect(safeNext("/")).toBe("/");
  });

  it("AC-1.1 safe-next rejects off-site targets", () => {
    for (const bad of [
      "//evil.com",
      "//evil.com/profile",
      "https://evil.com",
      "http://evil.com/",
      "javascript:alert(1)",
      "/\\evil.com",
      "\\\\evil.com",
      "evil.com",
      "/\u0000x",
      "/\nx",
      "",
      " /profile",
    ]) {
      expect(safeNext(bad), JSON.stringify(bad)).toBe("/");
    }
  });

  it("keeps percent-encoded characters encoded, so they stay part of the path", () => {
    expect(safeNext("/%0d%0aSet-Cookie:x")).toBe("/%0d%0aSet-Cookie:x");
  });

  it("refuses non-strings, very long values and the sign-in page itself", () => {
    expect(safeNext(undefined)).toBe("/");
    expect(safeNext(["/profile"])).toBe("/");
    expect(safeNext(`/${"a".repeat(3000)}`)).toBe("/");
    expect(safeNext("/sign-in?next=/profile")).toBe("/");
    expect(safeNext("/auth/callback")).toBe("/");
    expect(safeNext("//evil.com", "/home")).toBe("/home");
  });
});

describe("signInUrl", () => {
  it("AC-1.1 sends people to sign-in with where they were going", () => {
    expect(signInUrl("/profile")).toBe("/sign-in?next=%2Fprofile");
    expect(signInUrl("/tasks?filter=mine")).toBe("/sign-in?next=%2Ftasks%3Ffilter%3Dmine");
    expect(signInUrl("/")).toBe("/sign-in");
    expect(signInUrl("//evil.com")).toBe("/sign-in");
  });
});
