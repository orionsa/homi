import { describe, expect, it } from "vitest";

import { consentAddress } from "./consent";

const settings = {
  clientId: "made-up",
  consentUrl: "https://accounts.google.com/o/oauth2/v2/auth",
};
const visit = {
  redirectUri: "https://homi.example/google/callback",
  state: "some-state",
  verifier: "v".repeat(43),
};
const askedBy = (purpose: "drive" | "calendar") =>
  new URL(consentAddress(settings, { ...visit, purpose })).searchParams;

describe("Google's own screen", () => {
  it("013 AC-6.4 Google is asked only for calendars Homi makes and the account's address", () => {
    const asked = askedBy("calendar");
    expect(asked.get("scope")!.split(" ").sort()).toEqual([
      "email",
      "https://www.googleapis.com/auth/calendar.app.created",
      "openid",
    ]);
    // It would add the export's permission to this one (research R2).
    expect(asked.has("include_granted_scopes")).toBe(false);
  });

  it("011 AC-6.2 the export still asks only for the files Homi makes and the account's address", () => {
    const asked = askedBy("drive");
    expect(asked.get("scope")!.split(" ").sort()).toEqual([
      "email",
      "https://www.googleapis.com/auth/drive.file",
      "openid",
    ]);
    expect(asked.has("include_granted_scopes")).toBe(false);
  });
});
