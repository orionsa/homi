import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  PRIVILEGED_KEY,
  findPrivilegedKeyProblems,
  readScannedFiles,
} from "./check-privileged-key";

const usesKey = `const key = process.env.${PRIVILEGED_KEY};`;
const publicName = (suffix: string) => "NEXT_" + "PUBLIC_" + suffix;

describe("FR-050 privileged key used only by jobs and scripts", () => {
  it.each([
    "src/lib/jobs/backup.ts",
    "src/lib/jobs/reminders/send.ts",
    "src/lib/db/transaction.ts",
    "src/lib/env.ts",
    "scripts/seed.ts",
  ])("allows the key in %s", (filePath) => {
    expect(findPrivilegedKeyProblems([{ path: filePath, content: usesKey }])).toEqual([]);
  });

  it.each([
    "src/app/page.tsx",
    "src/app/api/health/route.ts",
    "src/modules/tasks/commands.ts",
    "src/lib/db/other.ts",
    "src/lib/jobsfake.ts",
    "next.config.ts",
  ])("fails when %s uses the key, naming the file and line", (filePath) => {
    const problems = findPrivilegedKeyProblems([
      { path: filePath, content: `// first line\n${usesKey}` },
    ]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(`${filePath}:2`);
  });

  it.each(["src/lib/env.test.ts", ".env.example", ".github/workflows/ci.yml"])(
    "allows the name in %s, which doesn't ship with the app",
    (filePath) => {
      expect(findPrivilegedKeyProblems([{ path: filePath, content: usesKey }])).toEqual([]);
    },
  );

  it.each(["SUPABASE_SERVICE_ROLE_KEY", "JOB_SECRET", "TEST_USER_PASSWORD", "DATABASE_URL"])(
    "fails on a browser-visible setting named like a secret (%s)",
    (suffix) => {
      const problems = findPrivilegedKeyProblems([
        { path: ".env.example", content: `${publicName(suffix)}=` },
      ]);
      expect(problems.some((p) => p.includes(publicName(suffix)))).toBe(true);
    },
  );

  it("allows ordinary browser-visible settings", () => {
    const content = [publicName("APP_URL"), publicName("SUPABASE_ANON_KEY")].join("=\n");
    expect(findPrivilegedKeyProblems([{ path: ".env.example", content }])).toEqual([]);
  });

  it("passes on this repository as it is now", () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const files = readScannedFiles(root);
    expect(files.some((f) => f.path === "src/lib/env.ts")).toBe(true);
    expect(findPrivilegedKeyProblems(files)).toEqual([]);
  });
});
