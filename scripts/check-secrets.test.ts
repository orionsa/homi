import { describe, expect, it } from "vitest";
import { GITLEAKS_ARGS, planSecretScan } from "./check-secrets";

describe("planSecretScan", () => {
  it("scans whenever gitleaks is installed", () => {
    expect(planSecretScan(true, false)).toBe("scan");
    expect(planSecretScan(true, true)).toBe("scan");
  });

  it("skips locally when gitleaks isn't installed", () => {
    expect(planSecretScan(false, false)).toBe("skip");
  });

  it("AC-7.1 never skips in CI: a missing gitleaks fails the check", () => {
    expect(planSecretScan(false, true)).toBe("fail");
  });

  it("scans the whole history and redacts values", () => {
    expect(GITLEAKS_ARGS.slice(0, 2)).toEqual(["git", "."]);
    expect(GITLEAKS_ARGS).toContain("--redact");
  });
});
