import { describe, expect, it } from "vitest";
import { checkChecklist } from "./check-pr-checklist";

const body = (howToTest: string) => `## Task

T003

## What changed and why

Something.

## How to test (on the Vercel preview link)

<!-- Copied from the task's steps. -->

${howToTest}

## Checklist

- [ ] CI is green
- [ ] Docs updated
`;

describe("checkChecklist", () => {
  it("AC-2.1 checklist gate fails while any How to test box is unticked", () => {
    const result = checkChecklist(body("- [x] Sign in\n- [ ] Open the profile\n- [x] Sign out"));
    expect(result).toEqual({ ok: false, problems: ["Not ticked yet: Open the profile"] });
  });

  it("AC-2.1 checklist gate passes when every How to test box is ticked", () => {
    const result = checkChecklist(body("- [x] Sign in\n- [X] Open the profile"));
    expect(result).toEqual({ ok: true, ticked: 2 });
  });

  it("ignores the separate Checklist section, which isn't the manual test", () => {
    expect(checkChecklist(body("- [x] Only step")).ok).toBe(true);
  });

  it("fails when the How to test section is missing", () => {
    const result = checkChecklist("## Task\n\nNo steps here.");
    expect(result.ok).toBe(false);
  });

  it("fails when the section has no checkboxes at all", () => {
    const result = checkChecklist(body("Just read the code."));
    expect(result).toEqual({
      ok: false,
      problems: ['The "How to test" section has no checklist items to tick.'],
    });
  });

  it("fails on an empty or missing description", () => {
    expect(checkChecklist("").ok).toBe(false);
    expect(checkChecklist(undefined).ok).toBe(false);
    expect(checkChecklist(null).ok).toBe(false);
  });

  it("ignores checkboxes inside template comments", () => {
    const result = checkChecklist(
      body("<!--\n- [ ] example from the template\n-->\n- [x] Real step"),
    );
    expect(result).toEqual({ ok: true, ticked: 1 });
  });

  it("handles Windows line endings and * bullets", () => {
    const result = checkChecklist(body("* [x] One\n* [x] Two").replace(/\n/g, "\r\n"));
    expect(result).toEqual({ ok: true, ticked: 2 });
  });

  it("reports every unticked item, in order", () => {
    const result = checkChecklist(body("- [ ] First\n- [x] Second\n- [ ] Third"));
    expect(result).toEqual({
      ok: false,
      problems: ["Not ticked yet: First", "Not ticked yet: Third"],
    });
  });
});
