import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  isFixedTestHost,
  isProjectPreview,
  purposeOf,
  readState,
  sameValue,
  signState,
  STATE_MINUTES,
} from "./state";

const key = randomBytes(32);
const now = new Date("2027-03-10T10:00:00Z");
const minutesLater = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
const nonce = randomBytes(24).toString("base64url");
const memberId = "member-1";
const origin = "https://homi-git-my-branch-scope.vercel.app";
const purpose = "drive" as const;

describe("the signed state", () => {
  it("comes back as it was signed, for ten minutes", () => {
    const state = signState({ nonce, memberId, origin, purpose }, key, now);
    expect(readState(state, key, now)).toEqual({ nonce, memberId, origin, purpose });
    expect(readState(state, key, minutesLater(STATE_MINUTES))).toEqual({
      nonce,
      memberId,
      origin,
      purpose,
    });
    expect(readState(state, key, minutesLater(STATE_MINUTES + 0.1))).toBeNull();
    // Signed in the future: not by our servers.
    expect(readState(state, key, minutesLater(-2))).toBeNull();
  });

  it("says what the visit is for, and without it it's the export's", async () => {
    const calendar = { nonce, memberId, origin, purpose: "calendar" as const };
    expect(readState(signState(calendar, key, now), key, now)).toEqual(calendar);

    // As it was signed before spec 013: a visit under way during a deploy still works.
    const { createHmac, hkdfSync } = await import("node:crypto");
    const signed = (content: object) => {
      const payload = Buffer.from(JSON.stringify(content)).toString("base64url");
      const signingKey = Buffer.from(
        hkdfSync("sha256", key, Buffer.alloc(0), "homi-google-state-v1", 32),
      );
      return `${payload}.${createHmac("sha256", signingKey).update(payload).digest("base64url")}`;
    };
    const before = { nonce, memberId, origin, at: now.getTime() };
    expect(readState(signed(before), key, now)).toEqual({ nonce, memberId, origin, purpose });
    expect(readState(signed({ ...before, purpose: "photos" }), key, now)).toBeNull();

    // Too late to connect, but the person still returns to the right screen.
    const late = signState(calendar, key, minutesLater(-60));
    expect(readState(late, key, now)).toBeNull();
    expect(purposeOf(late, key)).toBe("calendar");
    for (const notOurs of [signState(calendar, randomBytes(32), now), "", signed(before)]) {
      expect(purposeOf(notOurs, key)).toBe("drive");
    }
  });

  it("015 AC-1.1 an import's visit is its own kind, and code from before it can still pass it on", () => {
    const choosing = { nonce, memberId, origin, purpose: "import" as const };
    const state = signState(choosing, key, now);
    expect(readState(state, key, now)).toEqual(choosing);
    expect(purposeOf(state, key)).toBe("import");

    // The fixed test address runs the last merge's code, which knows only these
    // two purposes and ignores a field it doesn't know. If it couldn't read
    // this, no preview could try the chooser before it's merged.
    const content = JSON.parse(Buffer.from(state.split(".")[0]!, "base64url").toString("utf8"));
    expect(["drive", "calendar"]).toContain(content.purpose);
    expect(content.origin).toBe(origin);
  });

  it("is refused when it's changed, cut, or signed with another key", () => {
    const state = signState({ nonce, memberId, origin, purpose }, key, now);
    const [payload, signature] = state.split(".") as [string, string];
    const other = Buffer.from(
      JSON.stringify({ nonce, memberId, origin: "https://evil.example", at: now.getTime() }),
    ).toString("base64url");
    for (const changed of [
      `${other}.${signature}`,
      `${payload}.${signature.slice(0, -2)}`,
      `${payload}.`,
      payload,
      `${state}.more`,
      "",
      signState({ nonce, memberId, origin, purpose }, randomBytes(32), now),
    ]) {
      expect(readState(changed, key, now), changed).toBeNull();
    }
  });

  it("isn't signed with the token key itself", async () => {
    const { createHmac } = await import("node:crypto");
    const [payload, signature] = signState({ nonce, memberId, origin, purpose }, key, now).split(
      ".",
    ) as [string, string];
    expect(createHmac("sha256", key).update(payload).digest("base64url")).not.toBe(signature);
  });

  it("compares the cookie's value whole", () => {
    expect(sameValue(nonce, nonce)).toBe(true);
    expect(sameValue(nonce, `${nonce}a`)).toBe(false);
    expect(sameValue(nonce, "")).toBe(false);
  });
});

describe("which addresses a code may be passed on to", () => {
  const testHost = "homi-git-test-scope.vercel.app";

  it("the project's own previews, over https", () => {
    expect(isProjectPreview(origin, testHost)).toBe(true);
    expect(isProjectPreview("https://homi-git-011-a-t001-t006-scope.vercel.app", testHost)).toBe(
      true,
    );
  });

  it("nothing that only looks like one", () => {
    for (const address of [
      "http://homi-git-my-branch-scope.vercel.app",
      "https://homi-git-my-branch-other.vercel.app",
      "https://homi-git-my-branch-notscope.vercel.app.evil.example",
      "https://homi-git-my-branch-scope.vercel.app.evil.example",
      "https://homi-git-my-branch-scope.vercel.app:8443",
      "https://homi-git-my-branch-scope.vercel.app/path",
      "https://user@homi-git-my-branch-scope.vercel.app",
      "https://evil.example/homi-git-my-branch-scope.vercel.app",
      "https://other-git-my-branch-scope.vercel.app",
      "https://homi-abc123-scope.vercel.app",
      "https://homi-git-scope.vercel.app",
      "https://homi-git--scope.vercel.app",
      "https://homi-git-evil.x-scope.vercel.app",
      // The test address itself: that would go round in a circle.
      "https://homi-git-test-scope.vercel.app",
      "",
    ]) {
      expect(isProjectPreview(address, testHost), address).toBe(false);
    }
  });

  it("only as seen from the fixed test address", () => {
    expect(isFixedTestHost(testHost)).toBe(true);
    for (const host of [undefined, "", "homi-git-my-branch-scope.vercel.app", "localhost:3000"]) {
      expect(isFixedTestHost(host), host).toBe(false);
      expect(isProjectPreview(origin, host), host).toBe(false);
    }
  });
});
