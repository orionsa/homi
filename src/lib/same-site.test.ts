import { describe, expect, it } from "vitest";

import { isSameSitePost } from "./same-site";

const post = (headers: Record<string, string>) => isSameSitePost(new Headers(headers));

describe("isSameSitePost", () => {
  it("FR-004 allows a post from the address the app was opened at", () => {
    expect(post({ host: "localhost:3000", origin: "http://localhost:3000" })).toBe(true);
    expect(post({ host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000" })).toBe(true);
    expect(post({ host: "192.168.1.20:3000", origin: "http://192.168.1.20:3000" })).toBe(true);
    expect(post({ host: "homi.example", origin: "https://homi.example" })).toBe(true);
  });

  it("FR-004 behind a proxy, uses the forwarded host", () => {
    expect(
      post({
        host: "internal:8080",
        "x-forwarded-host": "homi.example",
        origin: "https://homi.example",
      }),
    ).toBe(true);
    expect(
      post({
        host: "homi.example",
        "x-forwarded-host": "internal:8080",
        origin: "https://homi.example",
      }),
    ).toBe(false);
  });

  it("FR-004 refuses a post from another site", () => {
    expect(post({ host: "homi.example", origin: "https://elsewhere.example" })).toBe(false);
    expect(post({ host: "homi.example", origin: "https://homi.example.elsewhere.example" })).toBe(
      false,
    );
    expect(post({ host: "localhost:3000", origin: "http://localhost:3001" })).toBe(false);
    expect(post({ host: "homi.example", origin: "null" })).toBe(false);
    expect(post({ origin: "https://homi.example" })).toBe(false);
  });

  it("FR-004 allows a post without an Origin (not a browser form on another site)", () => {
    expect(post({ host: "homi.example" })).toBe(true);
  });
});
