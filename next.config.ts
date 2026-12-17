import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { EnvError, parseEnv, pushKeysWarning } from "./src/lib/env";
import { STATIC_SECURITY_HEADERS } from "./src/lib/security-headers";

// Refuse to start (dev, build or start) when settings are missing or invalid.
// Next.js normally loads .env files itself; loading them here first makes sure
// they're read before validation. The message names settings, never values.
loadEnvConfig(process.cwd());
try {
  parseEnv(process.env);
  const warning = pushKeysWarning(process.env);
  if (warning) console.warn(`\n${warning}\n`);
} catch (error) {
  if (error instanceof EnvError) {
    console.error(`\n${error.message}\n`);
    process.exit(1);
  }
  throw error;
}

const nextConfig: NextConfig = {
  // The end-to-end tests build a second, production-mode copy of the app into
  // its own folder (playwright.config.ts); everything else uses .next.
  distDir: process.env.HOMI_DIST_DIR || ".next",
  reactStrictMode: true,
  poweredByHeader: false,
  // Security headers that never change, on every response (AC-7.4). The
  // Content Security Policy changes per request, so src/proxy.ts sets it.
  async headers() {
    return [{ source: "/:path*", headers: STATIC_SECURITY_HEADERS }];
  },
};

// Languages (research R4): connects src/i18n/request.ts to the app.
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
