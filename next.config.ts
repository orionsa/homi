import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { EnvError, parseEnv } from "./src/lib/env";

// Refuse to start (dev, build or start) when settings are missing or invalid.
// Next.js normally loads .env files itself; loading them here first makes sure
// they're read before validation. The message names settings, never values.
loadEnvConfig(process.cwd());
try {
  parseEnv(process.env);
} catch (error) {
  if (error instanceof EnvError) {
    console.error(`\n${error.message}\n`);
    process.exit(1);
  }
  throw error;
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
};

// Languages (research R4): connects src/i18n/request.ts to the app.
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
