/**
 * A stand-in for Google on this computer (specs 011 and 013), so the export to
 * Google Sheets and Google Calendar sync can be tried without a Google account.
 *
 *   npm run fake:google              (then npm run dev in another terminal)
 *   npm run fake:google -- --port 3102
 *
 * Its page lists the spreadsheets Homi made, with their tabs, and the calendars
 * with their entries. It has buttons to do what a person can do in Google, and
 * to make it busy, failing or slow, or lose its answers. Everything is forgotten when it stops.
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { parseArgs } from "node:util";

import { startFakeGoogle } from "../tests/fakes/google-server.ts";
import { FAKE_GOOGLE_PORT } from "./setup-local.ts";

const { values } = parseArgs({ options: { port: { type: "string" } } });

try {
  const fake = await startFakeGoogle({ port: Number(values.port ?? FAKE_GOOGLE_PORT) });
  console.log(`Fake Google is running at ${fake.url} (stop it with Ctrl+C).`);
} catch (error) {
  console.error(
    (error as { code?: string }).code === "EADDRINUSE"
      ? "Fake Google can't start: something already uses its port. Is it running in another terminal?"
      : error,
  );
  process.exitCode = 1;
}
