import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { describeError, log } from "@/lib/log";

import {
  FAKE_MESSAGE,
  startFakeGoogle,
  type FakeGoogle,
} from "../../../../tests/fakes/google-server";
import type { Workbook } from "../rules/workbook";
import { GoogleCallError } from "./google-client";
import { httpGoogleClient } from "./http";
import { googleSettings } from "./settings";

/** Every call against the fake is in tests/integration/google-client.test.ts. */

let fake: FakeGoogle;
beforeAll(async () => {
  fake = await startFakeGoogle();
});
beforeEach(() => fake.reset());
afterAll(() => fake.close());

const workbook: Workbook = {
  name: "Homi",
  rightToLeft: false,
  tabs: [{ marker: "about", title: "About", rows: [] }],
};

it("011 AC-6.6 no token or Google message reaches the log", async () => {
  const settings = googleSettings({
    GOOGLE_DRIVE_CLIENT_ID: "fake-client",
    GOOGLE_DRIVE_CLIENT_SECRET: "fake-client-secret",
    GOOGLE_TOKEN_KEY: Buffer.alloc(32, 1).toString("base64"),
    GOOGLE_ACCOUNTS_URL: fake.url,
    GOOGLE_API_URL: fake.url,
  })!;
  const client = httpGoogleClient(settings, { waitsMs: [] });
  const printed: string[] = [];
  const spies = (["info", "warn", "error", "log"] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation((...args) => void printed.push(args.join(" "))),
  );
  const tokens = ["fake-refresh-value", "fake-access-value", "fake-code-value", "fake-verifier"];
  const [refresh, access, code, verifier] = tokens as [string, string, string, string];

  const failures: unknown[] = [];
  const failing = async (call: () => Promise<unknown>) => {
    await call().then(
      () => expect.unreachable("the call should fail"),
      (error: unknown) => failures.push(error),
    );
  };
  await failing(() => client.exchangeCode(code, verifier, "http://localhost/google/callback"));
  await failing(() => client.accessToken(refresh));
  await failing(() => client.createSpreadsheet(access, workbook));
  await failing(() => client.trash(access, "file-1"));
  for (const status of [400, 403, 429, 500]) {
    fake.failNext({ status });
    await failing(() => client.fileState(access, "file-1"));
  }
  for (const error of failures) log.error("Google failed", { error: describeError(error) });
  // Nor through an error printed as it is, with everything attached to it.
  for (const error of failures) printed.push(JSON.stringify(error), String((error as Error).stack));
  spies.forEach((spy) => spy.mockRestore());

  expect(failures).toHaveLength(8);
  expect(failures.every((error) => error instanceof GoogleCallError)).toBe(true);
  for (const secret of [...tokens, FAKE_MESSAGE, "fake-client-secret"]) {
    expect(printed.join("\n")).not.toContain(secret);
  }
});
