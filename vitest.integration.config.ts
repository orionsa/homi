import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Integration tests (spec 001, research R18): run against local Supabase,
// using the same transaction helpers as the app.
// Run with: npm run db:start (once), then npm run test:integration
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // `server-only` stops server code from reaching the browser bundle. Outside
      // Next.js it would throw on import, so tests use its empty server version.
      "server-only": fileURLToPath(new URL("./node_modules/server-only/empty.js", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    globalSetup: ["tests/integration/setup.ts"],
    // The tests share one database, so test files run one after another.
    fileParallelism: false,
    testTimeout: 30_000,
  },
});
