import { defineConfig, mergeConfig } from "vitest/config";

import base from "./vitest.config";

// `npm run assistant:check` (spec 016, SC-001): sends the made-up messages to the
// AI in your settings. Never part of the tests: it needs a key and the network.
export default mergeConfig(
  { ...base, test: { ...base.test, include: [] } },
  defineConfig({
    test: {
      include: ["src/modules/assistant/check/check.ts"],
      testTimeout: 60 * 60_000,
      disableConsoleIntercept: true,
    },
  }),
);
