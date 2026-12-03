import { describe, expect, it } from "vitest";
import { checkRefusal, previewStatus } from "./check-preview-protection";

describe("checkRefusal", () => {
  it("AC-7.9 preview refuses unauthenticated visitors: redirect to Vercel's sign-in", () => {
    // Recorded from a Homi preview on 2026-12-03 (nonce shortened).
    const location =
      "https://vercel.com/sso-api?url=https%3A%2F%2Fhomi-git-branch-scope.vercel.app%2F&nonce=abc";
    expect(checkRefusal(302, location).refused).toBe(true);
  });

  it("AC-7.9 counts 401 and 403 as refused", () => {
    expect(checkRefusal(401, null).refused).toBe(true);
    expect(checkRefusal(403, null).refused).toBe(true);
  });

  it("AC-7.9 fails when the app itself answers", () => {
    expect(checkRefusal(200, null)).toEqual({
      refused: false,
      reason: "answered 200, so the app was reachable",
    });
  });

  it("AC-7.9 fails when the app redirects within the preview, e.g. to its sign-in page", () => {
    expect(checkRefusal(307, "/sign-in").refused).toBe(false);
    expect(checkRefusal(307, "https://homi-abc-scope.vercel.app/sign-in").refused).toBe(false);
  });

  it("isn't fooled by a host that only contains vercel.com", () => {
    expect(checkRefusal(302, "https://vercel.com.example.org/login").refused).toBe(false);
  });
});

describe("previewStatus", () => {
  it("waits while Vercel has no deployment for the commit yet", () => {
    expect(previewStatus([])).toEqual({ kind: "waiting" });
  });

  it("waits while the preview builds", () => {
    expect(previewStatus([{ url: null, state: "BUILDING", target: null }])).toEqual({
      kind: "waiting",
    });
  });

  it("returns the preview's address once ready", () => {
    expect(
      previewStatus([{ url: "homi-abc-scope.vercel.app", state: "READY", target: null }]),
    ).toEqual({
      kind: "ready",
      url: "homi-abc-scope.vercel.app",
    });
  });

  it("ignores production builds of the same commit", () => {
    expect(
      previewStatus([{ url: "homi-prod.vercel.app", state: "READY", target: "production" }]),
    ).toEqual({ kind: "waiting" });
  });

  it("stops when the preview failed to build", () => {
    expect(previewStatus([{ url: null, state: "ERROR", target: null }])).toEqual({
      kind: "failed",
      state: "ERROR",
    });
  });
});
