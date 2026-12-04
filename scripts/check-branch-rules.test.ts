import { describe, expect, it } from "vitest";
import { checkBranchRules, REQUIRED_CHECK, type Rule } from "./check-branch-rules";

// Shaped like GitHub's answer to GET /repos/{owner}/{repo}/rules/branches/main
// for the ruleset in accounts-setup.md, part 1.5 (fields the check ignores kept
// in, as GitHub sends them).
const source = { ruleset_source_type: "Repository", ruleset_source: "owner/homi", ruleset_id: 1 };
const recorded = [
  { type: "deletion", ...source },
  { type: "non_fast_forward", ...source },
  {
    type: "pull_request",
    parameters: {
      required_approving_review_count: 0,
      dismiss_stale_reviews_on_push: false,
      require_code_owner_review: false,
      require_last_push_approval: false,
      required_review_thread_resolution: true,
    },
    ...source,
  },
  {
    type: "required_status_checks",
    parameters: {
      strict_required_status_checks_policy: false,
      required_status_checks: [
        { context: "lint", integration_id: 15368 },
        { context: "unit", integration_id: 15368 },
        { context: REQUIRED_CHECK, integration_id: 15368 },
      ],
    },
    ...source,
  },
] as Rule[];

const publicRepo = { private: false };
const without = (type: string) => recorded.filter((rule) => rule.type !== type);

describe("checkBranchRules", () => {
  it("passes with the full ruleset", () => {
    expect(checkBranchRules(publicRepo, recorded)).toEqual({ status: "pass" });
  });

  it("FR-051 branch rules check fails when a rule is missing", () => {
    expect(checkBranchRules(publicRepo, without("pull_request"))).toEqual({
      status: "fail",
      problems: ['"Require a pull request before merging" is off.'],
    });
    expect(checkBranchRules(publicRepo, without("required_status_checks"))).toEqual({
      status: "fail",
      problems: ['"Require status checks to pass" is off or lists no checks.'],
    });
    expect(checkBranchRules(publicRepo, without("non_fast_forward"))).toEqual({
      status: "fail",
      problems: ['"Block force pushes" is off.'],
    });
  });

  it("FR-051 branch rules check fails with no rules at all", () => {
    const result = checkBranchRules(publicRepo, []);
    expect(result.status).toBe("fail");
    expect(result.status === "fail" && result.problems).toHaveLength(3);
  });

  it("FR-051 branch rules check requires the manual test checklist", () => {
    const rules = recorded.map((rule) =>
      rule.type === "required_status_checks"
        ? { ...rule, parameters: { required_status_checks: [{ context: "lint" }] } }
        : rule,
    );
    expect(checkBranchRules(publicRepo, rules)).toEqual({
      status: "fail",
      problems: [`The required status checks don't include "${REQUIRED_CHECK}".`],
    });
  });

  it("is skipped with a note while the repository is private", () => {
    const result = checkBranchRules({ private: true }, []);
    expect(result.status).toBe("skipped");
    expect(result.status === "skipped" && result.reason).toMatch(/private/);
  });
});
