import { afterEach, describe, expect, it, vi } from "vitest";

import { onRequestError } from "../instrumentation";

import { describeError, log, redact, redactConsole, redactText, REDACTED } from "./log";

// Made-up values shaped like the real thing; none of them work anywhere.
// The token is put together here, so the secret scanner doesn't mistake the
// source for a real one.
const jwt = ["eyJhbGciOiJIUzI1NiJ9", "eyJzdWIiOiIxMjM0In0", "c2lnbmF0dXJlLXBhcnQ"].join(".");
const email = "noa.tester@example.com";

afterEach(() => vi.restoreAllMocks());

/** What one log call printed, parsed. */
function captured(spy: { mock: { calls: unknown[][] } }): Record<string, unknown> {
  expect(spy.mock.calls).toHaveLength(1);
  return JSON.parse(String(spy.mock.calls[0]![0])) as Record<string, unknown>;
}

describe("redactText", () => {
  it("AC-7.7 log redacts personal data and secrets", () => {
    const cases: [string, string][] = [
      [`Sign-in failed for ${email}`, `Sign-in failed for ${REDACTED}`],
      [`token ${jwt} expired`, `token ${REDACTED} expired`],
      ["Authorization: Bearer abc.def-123", `Authorization: Bearer ${REDACTED}`],
      ["header Bearer abc.def-123 refused", `header Bearer ${REDACTED} refused`],
      ["key sb_secret_AbC123-xyz leaked", `key ${REDACTED} leaked`],
      [
        "postgres://postgres:hunter2@localhost:54322/postgres",
        `postgres://postgres:${REDACTED}@localhost:54322/postgres`,
      ],
      ["password=hunter2&next=/profile", `password=${REDACTED}&next=/profile`],
      ['{"password": "hunter2"}', `{"password": "${REDACTED}"}`],
      [
        "Cookie sb-127-auth-token=base64-abc; theme=dark",
        `Cookie sb-127-auth-token=${REDACTED}; theme=dark`,
      ],
      [
        "/auth/callback?code=abc&access_token=xyz",
        `/auth/callback?code=abc&access_token=${REDACTED}`,
      ],
    ];
    for (const [input, output] of cases) expect(redactText(input), input).toBe(output);
  });

  it("never logs an invite link's token (spec 002)", () => {
    const token = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJ_-01234";
    expect(redactText(`Request failed /join/${token}`)).toBe(`Request failed /join/${REDACTED}`);
    expect(redactText(`https://homi.example/join/${token}?x=1`)).toBe(
      `https://homi.example/join/${REDACTED}?x=1`,
    );
    expect(redactText("/join")).toBe("/join");
  });

  it("016 AC-5.7 the bot's key and the AI's key never reach the log", () => {
    // Put together here, so the secret scanner doesn't take them for real ones.
    const made = "Ab3-xyz_".repeat(5);
    const address = `https://api.telegram.example/bot12345678:${made}/sendMessage`;
    expect(redactText(address)).toBe(`https://api.telegram.example/${REDACTED}/sendMessage`);
    expect(redactText(`key AIza${made} refused`)).toBe(`key ${REDACTED} refused`);
    // Times and dates stay.
    expect(redactText("2027-01-02 16:30 to 17:45")).toBe("2027-01-02 16:30 to 17:45");
  });

  it("011 AC-6.6 Google's tokens, codes and secrets never reach the log", () => {
    // Put together here, so the secret scanner doesn't take them for real ones.
    const made = "Ab3-xyz_".repeat(4);
    for (const secret of [`ya29.${made}`, `1//0${made}`, `4/0${made}`, `GOCSPX-${made}`]) {
      expect(redactText(`Google said ${secret} is bad`)).toBe(`Google said ${REDACTED} is bad`);
    }
    expect(redactText("GET /google/callback?state=abc.def&code=xyz failed")).toBe(
      `GET /google/callback?${REDACTED} failed`,
    );
    // Dates and paths that look a little like them stay.
    const plain = "On 1/02/2026 see https://homi.example/4/0123456789abc and 1/2";
    expect(redactText(plain)).toBe(plain);
  });

  it("AC-7.7 leaves ordinary text alone", () => {
    const plain = "House 3f2a… saved 2 tasks at /profile (session expired: no)";
    expect(redactText(plain)).toBe(plain);
  });
});

describe("redact", () => {
  it("AC-7.7 removes secret-named values whole, however deep", () => {
    const circular: Record<string, unknown> = { name: "loop" };
    circular.self = circular;
    expect(
      redact({
        userId: "42",
        password: "hunter2",
        headers: { cookie: "a=b", Authorization: "Bearer x", accept: "text/html" },
        nested: [{ apiKey: "k", note: `mail ${email}` }],
        circular,
      }),
    ).toEqual({
      userId: "42",
      password: REDACTED,
      headers: { cookie: REDACTED, Authorization: REDACTED, accept: "text/html" },
      nested: [{ apiKey: REDACTED, note: `mail ${REDACTED}` }],
      circular: { name: "loop", self: "[circular]" },
    });
  });
});

describe("describeError", () => {
  it("AC-7.7 keeps the useful parts of an error, redacted", () => {
    const error = Object.assign(new Error(`duplicate key for ${email}`), { digest: "123" });
    const described = describeError(error);
    expect(described.name).toBe("Error");
    expect(described.message).toBe(`duplicate key for ${REDACTED}`);
    expect(described.digest).toBe("123");
    expect(described.stack).not.toContain(email);
    expect(describeError("plain string")).toEqual({ name: "NonError", message: "plain string" });
  });
});

describe("log", () => {
  it("AC-7.7 writes one redacted JSON line at the right level", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    log.warn(`Odd sign-in for ${email}`, { token: jwt, count: 2 });
    const entry = captured(spy);
    expect(entry).toMatchObject({
      level: "warn",
      message: `Odd sign-in for ${REDACTED}`,
      token: REDACTED,
      count: 2,
    });
    expect(String(spy.mock.calls[0]![0])).not.toContain(email);
  });
});

describe("onRequestError", () => {
  it("AC-7.7 server errors are logged without personal data", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await onRequestError(
      new Error(`Couldn't save the expense for ${email}`),
      {
        path: `/profile?access_token=${jwt}`,
        method: "POST",
        headers: { cookie: "sb-auth-token=secret" },
      },
      {
        routerKind: "App Router",
        routePath: "/(app)/profile",
        routeType: "action",
        renderSource: "react-server-components",
        revalidateReason: undefined,
      },
    );
    const entry = captured(spy);
    expect(entry).toMatchObject({
      level: "error",
      message: "Request failed",
      method: "POST",
      path: "/profile",
      route: "/(app)/profile",
      routeType: "action",
      error: { name: "Error", message: `Couldn't save the expense for ${REDACTED}` },
    });
    const line = String(spy.mock.calls[0]![0]);
    for (const secret of [email, jwt, "sb-auth-token"]) expect(line).not.toContain(secret);
  });
});

describe("redactConsole", () => {
  it("AC-7.7 everything printed on the server is redacted, Next.js's own error reports included", () => {
    const printed: unknown[][] = [];
    const fake = {
      log: (...args: unknown[]) => printed.push(args),
      info: (...args: unknown[]) => printed.push(args),
      warn: (...args: unknown[]) => printed.push(args),
      error: (...args: unknown[]) => printed.push(args),
      debug: (...args: unknown[]) => printed.push(args),
    } as unknown as Console;
    redactConsole(fake);
    redactConsole(fake); // a second call doesn't wrap twice

    const error = Object.assign(new Error(`Failed for ${email}`), { digest: "99" });
    fake.error(" ⨯", error);
    fake.warn(`token=${jwt}`, { password: "hunter2" }, 3);

    expect(printed).toHaveLength(2);
    const [prefix, report] = printed[0] as [string, string];
    expect(prefix).toBe(" ⨯");
    expect(report).toContain(`Error: Failed for ${REDACTED}`);
    expect(report).toContain("digest: 99");
    expect(report).not.toContain(email);
    expect(printed[1]).toEqual([`token=${REDACTED}`, { password: REDACTED }, 3]);
  });
});
