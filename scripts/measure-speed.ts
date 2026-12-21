/**
 * Measures how fast the app answers (spec 006, T001; research R12).
 *
 * Signs in as Admin A on a deployed address (normally the fixed test
 * address), then:
 * - opens each main screen 10 times;
 * - saves the profile's name 10 times, then puts it back.
 * It prints, per step, the 9-of-10 time and the slowest, as a table ready to
 * paste into a pull request. The targets (docs/product/ui-ux.md, "Speed
 * targets"): under 1 s for 9 of 10, none over 2 s.
 *
 * Settings, from `.env.local` (never committed):
 * - MEASURE_BASE_URL: the address to measure, for example the fixed test address;
 * - MEASURE_USER_PASSWORD: the test logins' password on that address
 *   (falls back to TEST_USER_PASSWORD, the local one);
 * - VERCEL_AUTOMATION_BYPASS_SECRET (optional): Vercel's "Protection Bypass
 *   for Automation" value, sent as the `x-vercel-protection-bypass` header,
 *   because the test address is behind Vercel's sign-in.
 *
 * It refuses production (HOMI_ENV=production, or an address without test
 * sign-in), and never prints the password, the bypass value or cookies.
 *
 * Usage:
 *   node --env-file-if-exists=.env.local scripts/measure-speed.ts
 *   (or: npm run measure:speed)
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { fileURLToPath } from "node:url";

import { seedDocumentsId } from "./seed-documents.ts";
import { SEED_HOUSES } from "./seed.ts";

/** How many times each step is timed. */
export const RUNS = 10;
/** The targets of spec 006 AC-3.3, in milliseconds. */
export const TARGET_MS = 1000;
export const LIMIT_MS = 2000;

/**
 * The month a year before `now` ("YYYY-MM", UTC): the money dashboard is
 * timed there too (spec 009, SC-002), so its 12-month trend reaches back
 * into older data than this month's.
 */
export function yearBack(now: Date): string {
  const year = now.getUTCFullYear() - 1;
  return `${year}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * The screens opened, in order. A screen behind a release switch is
 * `optional`: skipped where it answers "page not found".
 */
export const SCREENS = [
  { step: "Open Today", path: "/" },
  { step: "Open Members", path: "/members" },
  { step: "Open Profile", path: "/profile" },
  { step: "Open House settings", path: "/settings/house" },
  { step: "Open Money", path: "/money", optional: true },
  // Spec 009: Money opens on the dashboard; here on a month a year back.
  {
    step: "Open Money's dashboard a year back",
    path: `/money?month=${yearBack(new Date())}`,
    optional: true,
  },
  // Spec 010 (SC-004): Documents, and the seeded car insurance with its PDF and bill.
  { step: "Open Documents", path: "/documents", optional: true },
  {
    step: "Open a document",
    path: `/documents/${seedDocumentsId(SEED_HOUSES[0].id, "car-insurance")}`,
    optional: true,
  },
] as const;

export const LOGIN_EMAIL = "admin.a@example.com";

export type MeasureSettings = {
  baseUrl: string;
  password: string;
  bypass?: string;
};

/** The settings to measure with, or a plain-language reason to refuse. */
export function measureSettings(env: Record<string, string | undefined>): MeasureSettings | string {
  if (env.HOMI_ENV === "production") {
    return "Refusing: HOMI_ENV is production. Production has no test logins; time it by hand (quickstart, Scenario 4, step 5).";
  }
  const raw = env.MEASURE_BASE_URL;
  if (!raw) return "MEASURE_BASE_URL is missing from .env.local: set it to the test address.";
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "MEASURE_BASE_URL isn't an address (for example https://….vercel.app).";
  }
  if (url.protocol !== "https:" && url.hostname !== "localhost") {
    return "MEASURE_BASE_URL must start with https:// (or be localhost).";
  }
  const password = env.MEASURE_USER_PASSWORD || env.TEST_USER_PASSWORD;
  if (!password) {
    return "MEASURE_USER_PASSWORD (or TEST_USER_PASSWORD) is missing from .env.local: the test logins' password.";
  }
  return {
    baseUrl: url.origin,
    password,
    bypass: env.VERCEL_AUTOMATION_BYPASS_SECRET || undefined,
  };
}

/** The headers every request carries: the bypass, when there is one. */
export function requestHeaders(settings: MeasureSettings): Record<string, string> {
  if (!settings.bypass) return {};
  return {
    "x-vercel-protection-bypass": settings.bypass,
    // Vercel then sets a cookie too, so the page's own requests pass as well.
    "x-vercel-set-bypass-cookie": "true",
  };
}

/**
 * The time that 9 of 10 tries beat or match (the 90th percentile, nearest
 * rank): sort, then take the value at rank ceil(0.9 × n).
 */
export function nineOfTen(times: readonly number[]): number {
  if (times.length === 0) throw new Error("No times to summarise.");
  const sorted = [...times].sort((a, b) => a - b);
  const rank = Math.ceil(0.9 * sorted.length);
  return sorted[rank - 1]!;
}

export type StepResult = { step: string; times: number[] };

export type StepSummary = {
  step: string;
  nineOfTen: number;
  slowest: number;
  meetsTarget: boolean;
};

export function summarise(result: StepResult): StepSummary {
  const ninth = nineOfTen(result.times);
  const slowest = Math.max(...result.times);
  return {
    step: result.step,
    nineOfTen: ninth,
    slowest,
    meetsTarget: ninth < TARGET_MS && slowest <= LIMIT_MS,
  };
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(2)} s`;
}

/**
 * The table for a pull request. Only step names and times go in it: never a
 * setting's value.
 */
export function formatTable(results: readonly StepResult[], heading: string): string {
  const lines = [
    heading,
    "",
    "| Step | 9 of 10 under | Slowest | Target met |",
    "| --- | --- | --- | --- |",
  ];
  for (const summary of results.map(summarise)) {
    lines.push(
      `| ${summary.step} | ${seconds(summary.nineOfTen)} | ${seconds(summary.slowest)} | ${summary.meetsTarget ? "yes" : "no"} |`,
    );
  }
  lines.push(
    "",
    `Targets: 9 of ${RUNS} under ${seconds(TARGET_MS)}, none over ${seconds(LIMIT_MS)}.`,
  );
  return lines.join("\n");
}

async function main(): Promise<void> {
  const settings = measureSettings(process.env);
  if (typeof settings === "string") {
    console.error(settings);
    process.exitCode = 1;
    return;
  }
  // Loaded here, not at the top, so the unit tests don't need a browser.
  const { chromium, devices } = await import("@playwright/test");
  const browser = await chromium.launch();
  const context = await browser.newContext({
    ...devices["Pixel 7"],
    locale: "he-IL",
    baseURL: settings.baseUrl,
  });
  // The bypass goes only to the app's own address, never to other sites the
  // page talks to (Supabase, for example).
  const headers = requestHeaders(settings);
  const appOrigin = new URL(settings.baseUrl).origin;
  if (Object.keys(headers).length > 0) {
    await context.route(
      (url) => url.origin === appOrigin,
      (route) => route.continue({ headers: { ...route.request().headers(), ...headers } }),
    );
  }
  const page = await context.newPage();
  const results: StepResult[] = [];
  try {
    // Sign in through the test form. Production never shows it, so an address
    // without it is refused here as a second guard.
    await page.goto("/sign-in?next=%2F");
    const email = page.locator('input[name="email"]');
    if ((await email.count()) === 0) {
      throw new Error(
        "This address has no test sign-in (production, or Vercel's sign-in page: check VERCEL_AUTOMATION_BYPASS_SECRET). Refusing.",
      );
    }
    await email.fill(LOGIN_EMAIL);
    await page.locator('input[name="password"]').fill(settings.password);
    await page.locator('form:has(input[name="email"]) button[type="submit"]').click();
    await page.waitForURL((url) => url.pathname !== "/sign-in", { timeout: 30_000 });

    for (const screen of SCREENS) {
      // One untimed visit first, so a sleeping server's start isn't counted
      // ten times; it's reported on its own line.
      const start = performance.now();
      const first = await page.goto(screen.path, { waitUntil: "load" });
      const coldMs = performance.now() - start;
      if (!first || first.status() >= 400) {
        if ("optional" in screen) continue;
        throw new Error(`${screen.path} answered ${first?.status() ?? "nothing"}.`);
      }
      // A redirect (to guided setup, say) would time another screen.
      const expectedPath = screen.path.split("?")[0];
      if (new URL(page.url()).pathname !== expectedPath) {
        throw new Error(
          `${expectedPath} went to ${new URL(page.url()).pathname}: finish Admin A's setup first.`,
        );
      }
      console.log(`${screen.step}: first open ${seconds(coldMs)} (not counted)`);
      const times: number[] = [];
      for (let run = 0; run < RUNS; run += 1) {
        const began = performance.now();
        await page.goto(screen.path, { waitUntil: "load" });
        await page.locator("main").first().waitFor();
        times.push(performance.now() - began);
      }
      results.push({ step: screen.step, times });
    }

    results.push({ step: "Save profile name", times: await timeProfileSaves(page) });
  } finally {
    await browser.close();
  }
  console.log("");
  console.log(
    formatTable(
      results,
      `Measured ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC from this computer, as Admin A.`,
    ),
  );
}

/**
 * Saves the profile's name RUNS times, alternating between a changed name and
 * the original, and puts the original back at the end. Each time runs from
 * the press to the button no longer busy: the save is done and the screen
 * shows it.
 */
async function timeProfileSaves(page: import("@playwright/test").Page): Promise<number[]> {
  await page.goto("/profile");
  const nameField = page.locator('input[name="displayName"]');
  const original = await nameField.inputValue();
  const save = page.locator('form:has(input[name="displayName"]) button[type="submit"]');
  const times: number[] = [];
  try {
    for (let run = 0; run < RUNS; run += 1) {
      await nameField.fill(run % 2 === 0 ? `${original} ·` : original);
      const answered = page.waitForResponse(
        (response) =>
          response.request().method() === "POST" && new URL(response.url()).pathname === "/profile",
      );
      const began = performance.now();
      await save.click();
      await answered;
      await save.and(page.locator(":not([aria-busy])")).waitFor();
      times.push(performance.now() - began);
    }
  } finally {
    if ((await nameField.inputValue()) !== original) {
      await nameField.fill(original);
      await save.click();
      await page.waitForTimeout(2000);
    }
  }
  return times;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    // Only the message: a stack or a request dump could hold a setting.
    console.error(error instanceof Error ? error.message.split("\n")[0] : "Measuring failed.");
    process.exitCode = 1;
  });
}
