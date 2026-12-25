import { expect, test } from "@playwright/test";

/**
 * Google's way back, in the real app (spec 011, T006). The round trip itself
 * is in tests/integration/google-connect.test.ts; this checks the headers as
 * they leave the app, because next.config.ts has the last word on them.
 */
test("011 AC-6.6 Google's answer is never cached, and its address is told to nobody", async ({
  request,
}) => {
  const response = await request.get("/google/callback?code=not-a-code&state=not-a-state", {
    maxRedirects: 0,
  });
  expect(response.status()).toBe(303);
  expect(response.headers()["location"]).toMatch(/\/money\/export\?connect=cancelled$/);
  expect(response.headers()["referrer-policy"]).toBe("no-referrer");
  expect(response.headers()["cache-control"]).toContain("no-store");
});
