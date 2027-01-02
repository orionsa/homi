import { existsSync } from "node:fs";

import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const createServerClient = vi.fn();
vi.mock("@supabase/ssr", () => ({ createServerClient }));

const { config, isDeveloperPath, NOT_FOUND_ADDRESS, proxy } = await import("./proxy");

/** A complete set of settings. All values are fake. */
const settings = {
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "fake-anon-key",
  DATABASE_URL: "postgresql://fake:fake@127.0.0.1:54322/postgres",
  SUPABASE_SERVICE_ROLE_KEY: "fake-service-role-key",
  JOB_SECRET: "fake-job-secret-that-is-at-least-32-chars",
  // Shaped like push keys, but made up: production requires them (spec 008).
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: `B${"A".repeat(86)}`,
  VAPID_PRIVATE_KEY: "A".repeat(43),
  VAPID_SUBJECT: "https://example.com",
};

function setEnvironment(homiEnv: string) {
  for (const [name, value] of Object.entries({ ...settings, HOMI_ENV: homiEnv })) {
    vi.stubEnv(name, value);
  }
}

const request = (path: string) => new NextRequest(new URL(path, "http://localhost:3000"));

beforeEach(() => {
  // A signed-out visitor, for the requests that get as far as Supabase.
  createServerClient.mockReturnValue({
    auth: { getUser: async () => ({ data: { user: null } }) },
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  createServerClient.mockReset();
});

describe("isDeveloperPath", () => {
  it("AC-7.5 matches /dev and everything under it, nothing else", () => {
    for (const path of ["/dev", "/dev/", "/dev/ui", "/dev/error", "/dev/a/b"]) {
      expect(isDeveloperPath(path), path).toBe(true);
    }
    for (const path of ["/", "/devices", "/developer", "/profile", "/api/dev"]) {
      expect(isDeveloperPath(path), path).toBe(false);
    }
  });
});

describe("proxy", () => {
  it("011 AC-6.6 Google's answer reaches its own page signed out, so its code isn't put in a sign-in address", async () => {
    setEnvironment("test");
    const back = await proxy(request("/google/callback?code=c&state=s"));
    expect(back.headers.get("location")).toBeNull();
    // Starting to connect needs a signed-in person, like any other page.
    const start = await proxy(request("/google/connect"));
    expect(start.headers.get("location")).toContain("/sign-in?next=");
  });

  it("AC-7.5 production answers page-not-found for every developer address", async () => {
    setEnvironment("production");
    for (const path of ["/dev/ui", "/dev/error", "/dev/session-expiry", "/dev/new-page?x=1"]) {
      const response = await proxy(request(path));
      expect(response.headers.get("x-middleware-rewrite"), path).toBe(
        `http://localhost:3000${NOT_FOUND_ADDRESS}`,
      );
      expect(response.headers.get("Content-Security-Policy"), path).toContain("default-src");
    }
    // Answered before the session is even looked at.
    expect(createServerClient).not.toHaveBeenCalled();
  });

  it("AC-7.5 the page-not-found address can never be a page", () => {
    // A folder starting with "_" is private in Next.js: never a page. Not
    // Next.js's own /_not-found, which Vercel answers with status 200.
    expect(NOT_FOUND_ADDRESS).toMatch(/^\/_[^/]+$/);
    expect(NOT_FOUND_ADDRESS).not.toBe("/_not-found");
    expect(existsSync(`src/app${NOT_FOUND_ADDRESS}`)).toBe(false);
  });

  it("AC-7.5 developer pages stay open outside production", async () => {
    for (const homiEnv of ["local", "test"]) {
      setEnvironment(homiEnv);
      const response = await proxy(request("/dev/ui"));
      expect(response.headers.get("x-middleware-rewrite"), homiEnv).toBeNull();
      expect(response.headers.get("location"), homiEnv).toBeNull();
    }
  });

  it("AC-7.5 other pages are unaffected in production", async () => {
    setEnvironment("production");
    const response = await proxy(request("/profile"));
    expect(response.headers.get("x-middleware-rewrite")).toBeNull();
    expect(response.headers.get("location")).toBe("http://localhost:3000/sign-in?next=%2Fprofile");
  });
});

describe("proxy: public homepage and privacy page (spec 004)", () => {
  const signedIn = () =>
    createServerClient.mockReturnValue({
      auth: { getUser: async () => ({ data: { user: { id: "fake-user" } } }) },
    });

  it("004 AC-1.1 signed out, the main address shows the homepage without a redirect", async () => {
    setEnvironment("production");
    const response = await proxy(request("/"));
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-rewrite")).toBe("http://localhost:3000/welcome");
    expect(response.headers.get("Content-Security-Policy")).toContain("default-src");
  });

  it("004 AC-1.2 signed in, the main address is the app and /welcome goes home", async () => {
    setEnvironment("production");
    signedIn();
    const home = await proxy(request("/"));
    expect(home.headers.get("x-middleware-rewrite")).toBeNull();
    expect(home.headers.get("location")).toBeNull();
    const welcome = await proxy(request("/welcome"));
    expect(welcome.headers.get("location")).toBe("http://localhost:3000/");
  });

  it("010 AC-8.2 signed-in pages aren't kept, but a document's file keeps its own cache and policy", async () => {
    setEnvironment("production");
    signedIn();
    const page = await proxy(request("/documents"));
    expect(page.headers.get("Cache-Control")).toBe("private, no-store");
    const file = await proxy(request("/document-files/h/documents/d/f.pdf"));
    expect(file.headers.get("Cache-Control")).toBeNull();
    expect(file.headers.get("Content-Security-Policy")).toBeNull();
    expect(page.headers.get("Content-Security-Policy")).toContain("default-src");
  });

  it("004 AC-2.1 the privacy page opens signed out and signed in", async () => {
    setEnvironment("production");
    const signedOut = await proxy(request("/privacy"));
    expect(signedOut.headers.get("location")).toBeNull();
    signedIn();
    const member = await proxy(request("/privacy"));
    expect(member.headers.get("location")).toBeNull();
  });

  it("004 AC-5.1 the terms page opens signed out and signed in", async () => {
    setEnvironment("production");
    const signedOut = await proxy(request("/terms"));
    expect(signedOut.headers.get("location")).toBeNull();
    signedIn();
    const member = await proxy(request("/terms"));
    expect(member.headers.get("location")).toBeNull();
  });
});

describe("which addresses go through the proxy", () => {
  // Next.js reads the matcher as a regular expression for the whole path.
  const runsFor = (path: string) =>
    config.matcher.some((pattern) => new RegExp(`^${pattern}$`).test(path));

  it("not the service worker, so a signed-out phone still gets it (spec 008, R2)", () => {
    expect(runsFor("/sw.js")).toBe(false);
    expect(runsFor("/icons/icon-192.png")).toBe(false);
    expect(runsFor("/")).toBe(true);
    expect(runsFor("/tasks")).toBe(true);
    expect(runsFor("/sw.jsx")).toBe(true);
    expect(runsFor("/api/notifications/x/action")).toBe(true);
  });

  it("016 AC-5.3 not Telegram's calls, which carry their own secret", () => {
    expect(runsFor("/api/telegram")).toBe(false);
    expect(runsFor("/api/telegram/x")).toBe(true);
    expect(runsFor("/profile/telegram")).toBe(true);
  });

  it("FR-033 not the scheduled jobs, which check their own secret", () => {
    expect(runsFor("/api/jobs/heartbeat")).toBe(false);
    expect(runsFor("/api/jobs/notifications-send")).toBe(false);
    expect(runsFor("/api/health")).toBe(true);
    expect(runsFor("/api/jobsearch")).toBe(true);
  });
});
