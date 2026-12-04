import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { checkSettings, checkWorkflow, WORKFLOW_PATH } from "./check-migrate-prod.ts";

const PUSH = `
      - run: |
          npx supabase db push --remote="$SUPABASE_PROD_PROJECT_REF" \\
            --password "$SUPABASE_PROD_DB_PASSWORD" --yes`;

const SAFE = `
jobs:
  migrate-prod:
    env:
      HOMI_ENV: production
    steps:
      # Never runs npm run seed: comments may say so.
      - name: Production migration never seeds
        run: node scripts/check-migrate-prod.ts${PUSH}
`;

describe("checkWorkflow", () => {
  it("AC-2.7 production migration never seeds: the real workflow passes", () => {
    expect(checkWorkflow(readFileSync(WORKFLOW_PATH, "utf8"))).toEqual([]);
  });

  it("AC-2.7 accepts a safe workflow whose comments and step names mention the seed", () => {
    expect(checkWorkflow(SAFE)).toEqual([]);
  });

  it.each([
    ["npm run seed", "      - run: npm run seed"],
    ["the seed script", "      - run: node scripts/seed.ts"],
    ["--include-seed", "      - run: npx supabase db push --include-seed"],
    ["a database reset", "      - run: npx supabase db reset --linked"],
    ["npm run db:reset", "      - run: npm run db:reset"],
  ])("AC-2.7 production migration never seeds: fails on %s", (_name, step) => {
    const problems = checkWorkflow(`${SAFE}${step}\n`);
    expect(problems.some((problem) => problem.includes("mentions seeding"))).toBe(true);
  });

  it("AC-2.7 fails when HOMI_ENV isn't production", () => {
    const problems = checkWorkflow(SAFE.replace("HOMI_ENV: production", "HOMI_ENV: test"));
    expect(problems).toContain("The workflow doesn't set HOMI_ENV to production.");
  });

  it("AC-2.7 fails when migrations go to the test project", () => {
    const problems = checkWorkflow(
      SAFE.replace("SUPABASE_PROD_PROJECT_REF", "SUPABASE_TEST_PROJECT_REF"),
    );
    expect(problems).toContain("The workflow pushes migrations to the test project.");
  });

  it("AC-2.7 fails when the workflow uses a test-project secret", () => {
    const problems = checkWorkflow(
      `${SAFE}      - env:\n          TEST_USER_PASSWORD: \${{ secrets.TEST_USER_PASSWORD }}\n`,
    );
    expect(problems.some((problem) => problem.includes("test-project secret"))).toBe(true);
  });

  it("AC-2.7 fails when nothing applies migrations", () => {
    const problems = checkWorkflow(SAFE.replace(PUSH, ""));
    expect(problems).toContain("The workflow has no `supabase db push` step.");
  });
});

describe("checkSettings", () => {
  const good = {
    HOMI_ENV: "production",
    SUPABASE_PROD_PROJECT_REF: "prodref",
    SUPABASE_TEST_PROJECT_REF: "testref",
  };

  it("AC-2.7 accepts production settings", () => {
    expect(checkSettings(good)).toEqual([]);
  });

  it("AC-2.7 fails when HOMI_ENV isn't production", () => {
    expect(checkSettings({ ...good, HOMI_ENV: "test" })).toEqual(["HOMI_ENV must be production."]);
  });

  it("AC-2.7 fails when the production reference is missing", () => {
    expect(checkSettings({ ...good, SUPABASE_PROD_PROJECT_REF: "" })).toEqual([
      "SUPABASE_PROD_PROJECT_REF is missing (accounts-setup.md, part 8).",
    ]);
  });

  it("AC-2.7 fails when the production reference is the test project's", () => {
    expect(checkSettings({ ...good, SUPABASE_PROD_PROJECT_REF: "testref" })).toEqual([
      "SUPABASE_PROD_PROJECT_REF is the test project's reference.",
    ]);
  });
});
