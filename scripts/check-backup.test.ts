import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { checkSettings, checkWorkflow, findLeftovers, WORKFLOW_PATH } from "./check-backup.ts";

const REAL_WORKFLOW = readFileSync(WORKFLOW_PATH, "utf8");

/** Adds a step to the real workflow's job. */
function withStep(step: string): string {
  return `${REAL_WORKFLOW.trimEnd()}\n${step}\n`;
}

describe("checkWorkflow", () => {
  it("AC-6.1 AC-6.4 the real backup workflow passes", () => {
    expect(checkWorkflow(REAL_WORKFLOW)).toEqual([]);
  });

  it.each([
    ["an uploaded artifact", "      - uses: actions/upload-artifact@v4"],
    ["a cache", "      - uses: actions/cache@v4"],
    ["setup-node's cache", "        cache: npm"],
  ])("AC-6.1 no artifacts uploaded: fails on %s", (_name, step) => {
    const problems = checkWorkflow(withStep(step));
    expect(problems.some((problem) => problem.includes("saves a build output"))).toBe(true);
  });

  it.each([
    ["set -x", "      - run: set -x"],
    ["--verbose", "      - run: rclone copyto a b --verbose"],
    ["-vv", "      - run: rclone lsf homi-drive: -vv"],
  ])("AC-6.1 no data in the log: fails on %s", (_name, step) => {
    const problems = checkWorkflow(withStep(step));
    expect(problems.some((problem) => problem.includes("detailed logging"))).toBe(true);
  });

  it.each([
    ["continue-on-error", "        continue-on-error: true"],
    ["|| true", "      - run: rclone copyto a b || true"],
    ["|| :", "      - run: rclone copyto a b || :"],
    ["|| exit 0", "      - run: rclone copyto a b || exit 0"],
    ["set +e", "      - run: set +e"],
    ["set +o pipefail", "      - run: set +o pipefail"],
  ])("AC-6.4 backup failures are not suppressed: fails on %s", (_name, step) => {
    const problems = checkWorkflow(withStep(step));
    expect(problems.some((problem) => problem.includes("hides a failure"))).toBe(true);
  });

  it("AC-6.4 backup failures are not suppressed: every step runs in bash", () => {
    const problems = checkWorkflow(REAL_WORKFLOW.replace(/^defaults:\n.*\n.*\n/m, ""));
    expect(problems.some((problem) => problem.includes("must run in bash"))).toBe(true);
  });

  it("AC-6.1 runs nightly at 00:30 UTC and by hand", () => {
    expect(checkWorkflow(REAL_WORKFLOW.replace('"30 0 * * *"', '"0 3 * * *"'))).toContain(
      'The workflow must run nightly at 00:30 UTC (cron: "30 0 * * *").',
    );
    expect(checkWorkflow(REAL_WORKFLOW.replace("  workflow_dispatch:\n", ""))).toContain(
      "The workflow must be possible to run by hand (workflow_dispatch).",
    );
  });

  it("ignores comments and step names, which may explain what the job doesn't do", () => {
    const explained = withStep(
      "      # Never uses actions/upload-artifact or continue-on-error.\n" +
        "      - name: No || true here\n" +
        "        run: echo ok",
    );
    expect(checkWorkflow(explained)).toEqual([]);
  });
});

describe("checkSettings", () => {
  // A made-up key of the right shape, and a Drive section with fake values.
  const PUBLIC_KEY = `age1${"q".repeat(58)}`;
  const POST_QUANTUM_KEY = `age1pq1${"q".repeat(1952)}`;
  const DRIVE = [
    "[homi-drive]",
    "type = drive",
    "client_id = example",
    "client_secret = example",
    "scope = drive.file",
    'token = {"access_token":"example"}',
  ].join("\n");
  const GOOD = {
    BACKUP_AGE_PUBLIC_KEY: PUBLIC_KEY,
    BACKUP_RCLONE_CONFIG: DRIVE,
    SUPABASE_PROD_PROJECT_REF: "prodref",
    SUPABASE_TEST_PROJECT_REF: "testref",
  };

  it("accepts correct settings", () => {
    expect(checkSettings(GOOD)).toEqual([]);
  });

  it("names each missing setting", () => {
    expect(checkSettings({})).toEqual([
      "The variable BACKUP_AGE_PUBLIC_KEY is missing (accounts-setup.md, part 6.1).",
      "The secret BACKUP_RCLONE_CONFIG is missing (accounts-setup.md, part 6.2).",
      "SUPABASE_PROD_PROJECT_REF is missing (accounts-setup.md, part 8).",
    ]);
  });

  it("accepts a post-quantum public key, which age-keygen makes since age 1.4", () => {
    expect(checkSettings({ ...GOOD, BACKUP_AGE_PUBLIC_KEY: POST_QUANTUM_KEY })).toEqual([]);
    expect(checkSettings({ ...GOOD, BACKUP_AGE_PUBLIC_KEY: `${POST_QUANTUM_KEY}\n` })).toEqual([]);
  });

  it("AC-6.1 refuses anything but an age public key, such as the private key", () => {
    const privateKey = `AGE-SECRET-KEY-1${"Q".repeat(58)}`;
    const postQuantumPrivateKey = `AGE-SECRET-KEY-PQ-1${"Q".repeat(100)}`;
    const notKeys = [
      privateKey,
      postQuantumPrivateKey,
      "age1short",
      `${PUBLIC_KEY}x`,
      `${POST_QUANTUM_KEY}x`,
      `# public key: ${POST_QUANTUM_KEY}`,
    ];
    for (const key of notKeys) {
      expect(checkSettings({ ...GOOD, BACKUP_AGE_PUBLIC_KEY: key }), key).toHaveLength(1);
    }
  });

  it("refuses a Drive connection that could see the whole Drive", () => {
    const problems = checkSettings({
      ...GOOD,
      BACKUP_RCLONE_CONFIG: DRIVE.replace("drive.file", "drive"),
    });
    expect(problems).toEqual([
      "BACKUP_RCLONE_CONFIG must use scope = drive.file, so the job only sees its own files.",
    ]);
  });

  it("refuses a Drive connection that isn't the homi-drive section or has no token", () => {
    expect(
      checkSettings({ ...GOOD, BACKUP_RCLONE_CONFIG: DRIVE.replace("[homi-drive]", "[other]") }),
    ).toHaveLength(1);
    expect(
      checkSettings({ ...GOOD, BACKUP_RCLONE_CONFIG: DRIVE.replace(/^token.*$/m, "") }),
    ).toEqual(["BACKUP_RCLONE_CONFIG has no token: finish `rclone config` first."]);
  });

  it("refuses the test project as production", () => {
    expect(checkSettings({ ...GOOD, SUPABASE_PROD_PROJECT_REF: "testref" })).toEqual([
      "SUPABASE_PROD_PROJECT_REF is the test project's reference.",
    ]);
  });

  it("never prints a setting's value", () => {
    const problems = checkSettings({
      ...GOOD,
      BACKUP_AGE_PUBLIC_KEY: "age1-not-a-key-value",
      BACKUP_RCLONE_CONFIG: "[homi-drive]\nsecret-looking-value",
    });
    expect(problems.join("\n")).not.toMatch(/not-a-key-value|secret-looking-value/);
  });
});

describe("findLeftovers", () => {
  let folder: string;
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it("AC-6.1 no artifacts uploaded: finds a dump, a copy or the Drive connection left behind", () => {
    folder = mkdtempSync(join(tmpdir(), "homi-backup-"));
    mkdirSync(join(folder, "plain.abc123"));
    mkdirSync(join(folder, "node_modules", "pkg"), { recursive: true });
    for (const name of [
      "plain.abc123/data.sql",
      "homi-prod-2026-12-06T003012Z.tar.gz.age",
      "rclone.conf",
      "node_modules/pkg/schema.sql",
      "notes.txt",
    ]) {
      writeFileSync(join(folder, name), "x");
    }
    expect(findLeftovers([folder]).map((path) => path.slice(folder.length + 1))).toEqual(
      expect.arrayContaining(["plain.abc123/data.sql", "homi-prod-2026-12-06T003012Z.tar.gz.age"]),
    );
    expect(findLeftovers([folder])).toHaveLength(3);
  });

  it("AC-6.1 finds nothing in a clean folder", () => {
    folder = mkdtempSync(join(tmpdir(), "homi-backup-"));
    writeFileSync(join(folder, "age-v1.3.2-linux-amd64.tar.gz"), "x");
    expect(findLeftovers([folder])).toEqual([]);
  });

  it("doesn't count the repository's own files, such as migrations", () => {
    folder = mkdtempSync(join(tmpdir(), "homi-backup-"));
    expect(findLeftovers(["supabase/migrations"])).toEqual([]);
  });
});
