import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TaskRow } from "./TaskRow";

const render = (element: React.ReactElement) => renderToStaticMarkup(element);

const base = {
  title: "Fix the sink",
  type: "todo" as const,
  typeLabel: "To-do",
  openLabel: "Open",
  href: "/tasks/1",
};

describe("TaskRow", () => {
  it("007 AC-4.4 a task row shows title, type, when, assignee and for whom", () => {
    const html = render(
      <TaskRow
        {...base}
        type="appointment"
        typeLabel="Appointment"
        when="Tue 16/12 · 16:00–16:30"
        assignee={{ name: "Dana Levi", label: "Dana", color: 3 }}
        forWhom="For Noam"
      />,
    );
    // One link that opens the task, holding everything on the row.
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toMatch(/^<a [^>]*href="\/tasks\/1"/);
    expect(html).toContain("<bdi>Fix the sink</bdi>");
    expect(html).toContain('<span class="sr-only">Appointment</span>');
    expect(html).toContain("Tue 16/12 · 16:00–16:30");
    expect(html).toContain("Dana");
    expect(html).toContain("For Noam");
    // The assignee's chip is in their colour; "Open" isn't shown.
    expect(html).toContain("member-3");
    expect(html).not.toContain(">Open<");
  });

  it("007 AC-4.4 a task with no assignee says Open", () => {
    expect(render(<TaskRow {...base} />)).toContain(">Open<");
  });

  it("007 AC-4.4 marks and the event are read out as text in the link", () => {
    const html = render(
      <TaskRow
        {...base}
        eventName="Hotel vacation"
        marks={[
          { label: "Overdue", tone: "warning" },
          { label: "Declined by Sam", tone: "neutral" },
        ]}
      />,
    );
    expect(html).toContain("Overdue");
    expect(html).toContain("Declined by Sam");
    expect(html).toContain("Hotel vacation");
    // Nothing on the row is hidden from screen readers except the icon and avatar.
    expect(html).not.toMatch(/aria-hidden="true"[^>]*>[^<]*Overdue/);
  });

  it("a done task is faded and its title struck through", () => {
    const html = render(<TaskRow {...base} faded />);
    expect(html).toContain("line-through");
    expect(render(<TaskRow {...base} />)).not.toContain("line-through");
  });

  it("is laid out with start and end only, so it mirrors", () => {
    const html = render(
      <TaskRow {...base} assignee={{ name: "Dana Levi", label: "Dana", color: 3 }} />,
    );
    expect(html).not.toMatch(/\b(ml|mr|pl|pr|left|right)-/);
    expect(html).not.toMatch(/text-(left|right)\b/);
  });
});
