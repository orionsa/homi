import { defineConfig } from "vitest/config";

// Security tests (spec 001, AC-7.1–7.3). Kept apart from the unit tests because
// they run outside programs (gitleaks, npm) and need internet access.
// Run with: npm run test:security
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/security/**/*.test.ts"],
    testTimeout: 60_000,
  },
});
