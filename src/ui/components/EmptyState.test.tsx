import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ListChecks } from "../icons";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";

describe("EmptyState", () => {
  it("shows a decorative icon, the title and what to do first", () => {
    const html = renderToStaticMarkup(
      <EmptyState
        icon={ListChecks}
        title="No tasks yet"
        description="Add the next doctor's appointment."
      />,
    );
    expect(html).toContain("<svg");
    expect(html).toContain('aria-hidden="true"');
    expect(html).toMatch(/<h3[^>]*>No tasks yet<\/h3>/);
    expect(html).toContain("Add the next doctor&#x27;s appointment.");
    expect(html).not.toContain("<button");
  });

  it("AC-3.6 with an action, shows its button, named by its text", () => {
    const html = renderToStaticMarkup(
      <EmptyState icon={ListChecks} title="No tasks yet" action={<Button>Add task</Button>} />,
    );
    expect(html).toMatch(/<button[^>]*>.*Add task.*<\/button>/);
  });
});
