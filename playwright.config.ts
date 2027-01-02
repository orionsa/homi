import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";

import { defineConfig, devices } from "@playwright/test";
import { generateVAPIDKeys } from "web-push";

import { CURRENT_DESIGN, DESIGN_COOKIE } from "./src/lib/design-cookie";

/**
 * End-to-end tests (spec 001, FR-032; research R14, R18).
 *
 * Every test runs four times: on an iPhone-size screen (Safari's engine) and
 * an Android-size screen (Chrome's engine), each in Hebrew and in English.
 * The frame's layout and navigation tests (tests/e2e/shell/, and
 * tests/e2e/look/frame.spec.ts) also run on a
 * computer screen, 1440 × 900, in both languages (spec 006, research R11);
 * feature tests stay on phones, since behaviour doesn't change with width.
 *
 * Until today's design is removed (spec 012, T015), half the projects run in
 * the new look and half in today's design, which production still shows, so
 * both are tested on both phones and in both languages (research R3).
 * The app runs as a production build (`next build` + `next start`).
 *
 * Run with: npm run test:e2e
 * Needs local Supabase (npm run db:start) and the app's settings in .env.local.
 */

// The test logins' password (TEST_USER_PASSWORD) and the app's settings come
// from .env.local locally (npm run setup:local) and from the runner in CI.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// Its own port, so it never collides with `npm run dev` (3000) or another app.
const PORT = 3100;
const APP_URL = `http://localhost:${PORT}`;
// A second copy of the app built as production (HOMI_ENV=production), for
// checking what production hides: test sign-in, developer pages (AC-1.6, AC-3.5).
const PRODUCTION_PORT = 3101;
const PRODUCTION_URL = `http://localhost:${PRODUCTION_PORT}`;
// Production requires push keys (src/lib/env.ts): this copy gets a pair made
// fresh for this run, never stored anywhere.
const productionPushKeys = generateVAPIDKeys();
// The local copy gets its own pair, so the browser can subscribe, and a stand-in
// push service (HOMI_FAKE_PUSH): nothing is ever sent to Apple or Google
// (spec 008, research R16). The tests' browsers stand in for their push
// subscription too (tests/e2e/notifications-browser.ts).
const localPushKeys = generateVAPIDKeys();

// A stand-in for Google (spec 011, research R13), on its own port: connecting
// and exporting never reach the real one.
const FAKE_GOOGLE_PORT = 3102;
const FAKE_GOOGLE_URL = `http://127.0.0.1:${FAKE_GOOGLE_PORT}`;

// Stand-ins for Telegram and the AI (spec 016, research R13). The bot's key and
// the webhook's secret are made for this run, for the app and the fakes alike.
const FAKE_TELEGRAM_PORT = 3103;
const FAKE_AI_PORT = 3104;
const fakeAssistant = {
  TELEGRAM_BOT_TOKEN: `${process.pid}:${randomBytes(24).toString("hex")}`,
  TELEGRAM_BOT_USERNAME: "homi_fake_bot",
  TELEGRAM_WEBHOOK_SECRET: randomBytes(32).toString("hex"),
  TELEGRAM_API_URL: `http://127.0.0.1:${FAKE_TELEGRAM_PORT}`,
  AI_BASE_URL: `http://127.0.0.1:${FAKE_AI_PORT}/v1`,
  AI_API_KEY: randomBytes(16).toString("hex"),
  AI_MODEL: "fake",
  AI_PROVIDER_NAME: "Fake AI",
};
const noAssistant = Object.fromEntries(Object.keys(fakeAssistant).map((name) => [name, ""]));

const phones = [
  { name: "phone-ios", device: devices["iPhone 15"] },
  { name: "phone-android", device: devices["Pixel 7"] },
];

const languages = [
  { name: "he", locale: "he-IL" },
  { name: "en", locale: "en-US" },
];

/** The projects that run in today's design; the others run in the new look. */
const inCurrentDesign = new Set(["phone-ios-en", "phone-android-he", "desktop-en"]);

/** The cookie that shows today's design; browsers a test opens itself get it too. */
const currentDesign = {
  cookies: [
    {
      name: DESIGN_COOKIE,
      value: CURRENT_DESIGN,
      domain: "localhost",
      path: "/",
      expires: -1,
      httpOnly: true,
      secure: false,
      sameSite: "Lax" as const,
    },
  ],
  origins: [],
};

const designOf = (project: string) =>
  inCurrentDesign.has(project) ? { storageState: currentDesign } : {};

export default defineConfig({
  testDir: "tests/e2e",
  // Fail CI if a test was left with `.only`.
  forbidOnly: Boolean(process.env.CI),
  // One retry in CI absorbs a rare slow start; a test that fails twice fails.
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: APP_URL,
    trace: "retain-on-failure",
    // No service workers in the test browsers (spec 008): every app page
    // registers Homi's, and once one controls a page, WebKit sends the page's
    // requests past Playwright's routes, so the slow-network checks stop
    // working. The tests stand in for the worker and push themselves
    // (tests/e2e/notifications-browser.ts).
    serviceWorkers: "block",
  },
  projects: [
    ...phones.flatMap((phone) =>
      languages.map((language) => ({
        name: `${phone.name}-${language.name}`,
        testIgnore: /[\\/]production(-look)?[\\/]/,
        use: {
          ...phone.device,
          locale: language.locale,
          ...designOf(`${phone.name}-${language.name}`),
        },
      })),
    ),
    ...languages.map((language) => ({
      name: `desktop-${language.name}`,
      testMatch: /[\\/]e2e[\\/](shell[\\/].*|look[\\/]frame)\.spec\.ts$/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        locale: language.locale,
        ...designOf(`desktop-${language.name}`),
      },
    })),
    {
      name: "production-mode",
      testMatch: /[\\/]production[\\/].*\.spec\.ts$/,
      use: { ...devices["Pixel 7"], locale: "he-IL", baseURL: PRODUCTION_URL },
    },
    {
      // Turns the `look` switch on and off (spec 012, T014). Every production
      // test reads the same switches, so this waits until the others are done.
      name: "production-look",
      testMatch: /[\\/]production-look[\\/].*\.spec\.ts$/,
      dependencies: ["production-mode"],
      use: { ...devices["Pixel 7"], locale: "he-IL", baseURL: PRODUCTION_URL },
    },
  ],
  webServer: [
    {
      command: `npm run fake:google -- --port ${FAKE_GOOGLE_PORT}`,
      url: FAKE_GOOGLE_URL,
      reuseExistingServer: false,
    },
    {
      command: `npm run fake:telegram -- --port ${FAKE_TELEGRAM_PORT} --ai-port ${FAKE_AI_PORT} --app ${APP_URL}`,
      url: fakeAssistant.TELEGRAM_API_URL,
      reuseExistingServer: false,
      env: fakeAssistant,
    },
    {
      command: `npm run build && npm run start -- --port ${PORT}`,
      url: `${APP_URL}/api/health`,
      // Always build and start this code fresh. If something already answers on
      // the port, Playwright stops with an error instead of testing that.
      reuseExistingServer: false,
      // A contact address, so the privacy page's contact line is tested (spec 004).
      env: {
        NEXT_PUBLIC_APP_URL: APP_URL,
        HOMI_CONTACT_EMAIL: "privacy@example.com",
        HOMI_ENV: "local",
        NEXT_PUBLIC_VAPID_PUBLIC_KEY: localPushKeys.publicKey,
        VAPID_PRIVATE_KEY: localPushKeys.privateKey,
        VAPID_SUBJECT: "https://localhost",
        HOMI_FAKE_PUSH: "1",
        // The fake takes any client; the secret and the key are made for this run.
        GOOGLE_DRIVE_CLIENT_ID: "fake-google",
        GOOGLE_DRIVE_CLIENT_SECRET: randomBytes(16).toString("hex"),
        GOOGLE_TOKEN_KEY: randomBytes(32).toString("base64"),
        GOOGLE_ACCOUNTS_URL: FAKE_GOOGLE_URL,
        GOOGLE_API_URL: FAKE_GOOGLE_URL,
        ...fakeAssistant,
      },
      timeout: 240_000,
    },
    {
      command: `npm run build && npm run start -- --port ${PRODUCTION_PORT}`,
      url: `${PRODUCTION_URL}/api/health`,
      reuseExistingServer: false,
      env: {
        HOMI_ENV: "production",
        HOMI_DIST_DIR: ".next-production",
        NEXT_PUBLIC_APP_URL: PRODUCTION_URL,
        // Production must never have a test password (src/lib/env.ts).
        TEST_USER_PASSWORD: "",
        // Nor the fake Google that .env.local may point at.
        GOOGLE_DRIVE_CLIENT_ID: "",
        GOOGLE_DRIVE_CLIENT_SECRET: "",
        GOOGLE_TOKEN_KEY: "",
        GOOGLE_ACCOUNTS_URL: "",
        GOOGLE_API_URL: "",
        // Nor the fake Telegram and AI.
        ...noAssistant,
        NEXT_PUBLIC_VAPID_PUBLIC_KEY: productionPushKeys.publicKey,
        VAPID_PRIVATE_KEY: productionPushKeys.privateKey,
        VAPID_SUBJECT: "https://localhost",
      },
      timeout: 240_000,
    },
  ],
});
