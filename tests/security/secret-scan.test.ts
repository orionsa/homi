/**
 * Secret scanning (spec 001, AC-7.1 and AC-7.2).
 *
 * Needs the gitleaks program. CI installs it; locally: brew install gitleaks.
 * Locally the tests are skipped with a note when gitleaks is missing; in CI
 * they always run.
 *
 * The fake keys are generated at random while the test runs, so no key-shaped
 * text is ever saved in the repository.
 */
import { spawnSync } from "node:child_process";
import { randomInt } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const config = path.join(repoRoot, ".gitleaks.toml");
const gitleaks = process.env.GITLEAKS_BIN ?? "gitleaks";

const installed = spawnSync(gitleaks, ["version"], { encoding: "utf8" }).status === 0;
if (!installed && !process.env.CI) {
  console.warn("Skipping secret-scan tests: gitleaks isn't installed (brew install gitleaks).");
}

function random(alphabet: string, length: number): string {
  return Array.from({ length }, () => alphabet[randomInt(alphabet.length)]).join("");
}
const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const ALNUM = UPPER + UPPER.toLowerCase() + "0123456789";

type Finding = { RuleID: string; File: string; StartLine: number; Secret: string };

function scanFolder(folder: string) {
  const result = spawnSync(
    gitleaks,
    ["dir", folder, "--config", config, "--redact", "--no-banner", "--no-color", "--verbose"],
    { encoding: "utf8" },
  );
  return { exitCode: result.status, output: `${result.stdout}\n${result.stderr}` };
}

function findingsIn(folder: string): Finding[] {
  const result = spawnSync(
    gitleaks,
    ["dir", folder, "--config", config, "--redact", "--no-banner"].concat([
      "--report-format",
      "json",
      "--report-path",
      "-",
    ]),
    { encoding: "utf8" },
  );
  return JSON.parse(result.stdout) as Finding[];
}

describe.skipIf(!installed && !process.env.CI)("secret scanning", () => {
  const folders: string[] = [];
  afterAll(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

  function folderWith(files: Record<string, string>): string {
    const folder = mkdtempSync(path.join(tmpdir(), "homi-secret-scan-"));
    folders.push(folder);
    for (const [name, content] of Object.entries(files)) {
      writeFileSync(path.join(folder, name), content);
    }
    return folder;
  }

  it("AC-7.1 secret scan fails and redacts", () => {
    const secret = "AKIA" + random("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567", 16);
    const folder = folderWith({ "config.ts": `// settings\nconst key = "${secret}";\n` });

    const { exitCode, output } = scanFolder(folder);

    expect(exitCode).toBe(1);
    expect(output).toContain("config.ts");
    expect(output).toMatch(/Line:\s+2/);
    expect(output).not.toContain(secret);
    expect(output).toContain("REDACTED");
  });

  it("AC-7.1 catches each kind of secret this project uses", () => {
    const password = random(ALNUM, 20);
    const folder = folderWith({
      "github.txt": `token = "ghp_${random(ALNUM, 36)}"\n`,
      "supabase.env": `SUPABASE_SERVICE_ROLE_KEY=sb_secret_${random(ALNUM, 32)}\n`,
      "database.env": `DATABASE_URL=postgresql://postgres.project:${password}@db.example.com:6543/postgres\n`,
    });

    const rules = findingsIn(folder).map((f) => `${path.basename(f.File)} ${f.RuleID}`);

    expect(rules.sort()).toEqual([
      "database.env postgres-connection-string-password",
      "github.txt github-pat",
      "supabase.env supabase-secret-key",
    ]);
    expect(findingsIn(folder).every((f) => f.Secret === "REDACTED")).toBe(true);
  });

  it("allows databases on this computer only, and placeholders without a password", () => {
    const folder = folderWith({
      "local.env": "DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres\n",
      "test.ts": 'const url = "postgresql://fake:fake@localhost:5432/postgres";\n',
      "ci.env": "DATABASE_URL=postgresql://ci-placeholder@127.0.0.1:54322/postgres\n",
    });
    expect(scanFolder(folder).exitCode).toBe(0);
  });

  it("AC-7.2 repository contains no credentials", () => {
    const result = spawnSync(
      gitleaks,
      ["git", repoRoot, "--config", config, "--redact", "--no-banner", "--no-color", "--verbose"],
      { encoding: "utf8" },
    );
    expect(`${result.stdout}${result.stderr}`).toContain("no leaks found");
    expect(result.status).toBe(0);
  });
});
