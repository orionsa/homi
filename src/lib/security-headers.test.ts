import { describe, expect, it } from "vitest";

import { contentSecurityPolicy, createNonce, STATIC_SECURITY_HEADERS } from "./security-headers";

const base = {
  nonce: "abc123",
  supabaseUrl: "https://project.supabase.co",
  appUrl: "https://homi.example",
  development: false,
};

function directives(policy: string): Map<string, string> {
  return new Map(
    policy.split("; ").map((part) => {
      const [name, ...values] = part.split(" ");
      return [name!, values.join(" ")];
    }),
  );
}

describe("contentSecurityPolicy", () => {
  it("AC-7.4 scripts and styles need this request's nonce", () => {
    const policy = directives(contentSecurityPolicy(base));
    expect(policy.get("script-src")).toBe("'self' 'nonce-abc123' 'strict-dynamic'");
    expect(policy.get("style-src")).toBe("'self' 'nonce-abc123'");
    expect(policy.get("default-src")).toBe("'self'");
    expect(policy.get("object-src")).toBe("'none'");
  });

  it("AC-7.4 connections go only to the app and Supabase", () => {
    const policy = directives(contentSecurityPolicy(base));
    expect(policy.get("connect-src")).toBe(
      "'self' https://project.supabase.co wss://project.supabase.co",
    );
    const local = directives(
      contentSecurityPolicy({ ...base, supabaseUrl: "http://127.0.0.1:54321/" }),
    );
    expect(local.get("connect-src")).toBe("'self' http://127.0.0.1:54321 ws://127.0.0.1:54321");
  });

  it("the service worker may come only from the app itself (spec 008, R2)", () => {
    expect(directives(contentSecurityPolicy(base)).get("worker-src")).toBe("'self'");
  });

  it("AC-7.4 pages can't be framed by other sites", () => {
    expect(directives(contentSecurityPolicy(base)).get("frame-ancestors")).toBe("'none'");
  });

  it("AC-7.4 upgrades plain requests only when the app itself is on HTTPS", () => {
    expect(contentSecurityPolicy(base)).toContain("upgrade-insecure-requests");
    expect(contentSecurityPolicy({ ...base, appUrl: "http://localhost:3000" })).not.toContain(
      "upgrade-insecure-requests",
    );
  });

  it("AC-7.4 style attributes are allowed, but <style> tags still need the nonce", () => {
    const policy = directives(contentSecurityPolicy(base));
    expect(policy.get("style-src-attr")).toBe("'unsafe-inline'");
    expect(policy.get("style-src")).toBe("'self' 'nonce-abc123'");
    expect(policy.has("style-src-elem")).toBe(false);
  });

  it("AC-7.4 allows eval and unsigned styles only in development", () => {
    const production = directives(contentSecurityPolicy(base));
    for (const [name, value] of production) {
      if (name !== "style-src-attr") expect(value, name).not.toContain("unsafe-");
    }
    const dev = directives(contentSecurityPolicy({ ...base, development: true }));
    expect(dev.get("script-src")).toBe("'self' 'nonce-abc123' 'strict-dynamic' 'unsafe-eval'");
    expect(dev.get("style-src")).toBe("'self' 'unsafe-inline'");
  });
});

describe("createNonce", () => {
  it("AC-7.4 makes a different nonce every time", () => {
    const nonces = new Set(Array.from({ length: 50 }, createNonce));
    expect(nonces.size).toBe(50);
    for (const nonce of nonces) expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });
});

describe("STATIC_SECURITY_HEADERS", () => {
  it("AC-7.4 has HSTS, nosniff, referrer and permissions policies", () => {
    const headers = new Map(STATIC_SECURITY_HEADERS.map(({ key, value }) => [key, value]));
    expect(headers.get("Strict-Transport-Security")).toMatch(/^max-age=\d{8,}/);
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headers.get("Permissions-Policy")).toContain("camera=()");
    expect(headers.get("Permissions-Policy")).toContain("geolocation=()");
  });
});
