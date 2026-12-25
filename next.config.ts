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
  // A document's file is sent to a server action: a PDF up to 3 MB, plus the
  // form around it (spec 010, research R7). The default limit is 1 MB.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  // The development server prints every address; this one has Google's code in it.
  logging: { incomingRequests: { ignore: [/^\/google\/callback/] } },
  // Security headers that never change, on every response (AC-7.4). The
  // Content Security Policy changes per request, so src/proxy.ts sets it.
  async headers() {
    return [
      { source: "/:path*", headers: STATIC_SECURITY_HEADERS },
      // Google's round trip (spec 011): its addresses, which hold a one-time
      // code, are told to nobody. Here, because these headers win over a route's own.
      { source: "/google/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
      // The service worker (spec 008, R2): always checked for a new version,
      // and allowed to handle the whole app.
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache" },
          { key: "Service-Worker-Allowed", value: "/" },
          { key: "Content-Type", value: "text/javascript; charset=utf-8" },
        ],
      },
    ];
  },
};

// Languages (research R4): connects src/i18n/request.ts to the app.
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
