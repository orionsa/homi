import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests (spec 001, FR-032; research R14, R18).
 *
 * Every test runs four times: on an iPhone-size screen (Safari's engine) and
 * an Android-size screen (Chrome's engine), each in Hebrew and in English.
 * The app runs as a production build (`next build` + `next start`).
 *
 * Run with: npm run test:e2e
 * Needs local Supabase (npm run db:start) and the app's settings in .env.local.
 */

// Its own port, so it never collides with `npm run dev` (3000) or another app.
const PORT = 3100;
const APP_URL = `http://localhost:${PORT}`;

const phones = [
  { name: "phone-ios", device: devices["iPhone 15"] },
  { name: "phone-android", device: devices["Pixel 7"] },
];

const languages = [
  { name: "he", locale: "he-IL" },
  { name: "en", locale: "en-US" },
];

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
  },
  projects: phones.flatMap((phone) =>
    languages.map((language) => ({
      name: `${phone.name}-${language.name}`,
      use: { ...phone.device, locale: language.locale },
    })),
  ),
  webServer: {
    command: `npm run build && npm run start -- --port ${PORT}`,
    url: `${APP_URL}/api/health`,
    // Always build and start this code fresh. If something already answers on
    // the port, Playwright stops with an error instead of testing that.
    reuseExistingServer: false,
    env: { NEXT_PUBLIC_APP_URL: APP_URL },
    timeout: 240_000,
  },
});
