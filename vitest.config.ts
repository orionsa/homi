import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // As in vitest.integration.config.ts: `server-only` throws outside
      // Next.js, so tests use its empty server version. Modules that call
      // notifications (spec 008) reach server-only code through their index.
      "server-only": fileURLToPath(new URL("./node_modules/server-only/empty.js", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: [
      "src/**/*.test.ts",
      "src/**/*.test.tsx",
      "scripts/**/*.test.ts",
      "tests/boundaries/**/*.test.ts",
      "tests/assistant/**/*.test.ts",
      "eslint-rules/**/*.test.js",
    ],
  },
});
