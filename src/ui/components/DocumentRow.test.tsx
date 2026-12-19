import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DocumentRow, type DocumentRowProps } from "./DocumentRow";

const render = (props: DocumentRowProps, dir: "rtl" | "ltr") =>
  renderToStaticMarkup(
    <div dir={dir}>
      <DocumentRow {...props} />
    </div>,
  );

const english: DocumentRowProps = {
  name: "Mazda car test",
  typeLabel: "Car test",
  owner: { kind: "car", label: "Mazda 3", carLabel: "Car" },
  expiresOn: "31/03/2027",
  distance: "in 12 days",
  state: { label: "Dana has it", tone: "info" },
  href: "/documents/1",
};

const hebrew: DocumentRowProps = {
  name: "הדרכון של נועם",
  typeLabel: "דרכון",
  owner: { kind: "member", name: "נועם לוי", label: "נועם", color: 5 },
  expiresOn: "16/12/2026",
  distance: "פג לפני 3 ימים",
  urgent: true,
  state: { label: "פתוחה", tone: "accent" },
  href: "/documents/2",
};

describe("DocumentRow", () => {
  it.each([
    ["ltr", english],
    ["rtl", hebrew],
  ] as const)(
    "010 AC-3.2 DocumentRow shows its name, type, owner, expiry and state in words (%s)",
    (dir, props) => {
      const html = render(props, dir);
      // One link that opens the document, holding everything on the row.
      expect(html.match(/<a /g)).toHaveLength(1);
      expect(html).toContain(`href="${props.href}"`);
      expect(html).toContain(`<bdi>${props.name}</bdi>`);
      expect(html).toContain(props.typeLabel);
      expect(html).toContain(props.expiresOn);
      expect(html).toContain(props.distance);
      // The state is in words, not only a colour.
      expect(html).toContain(`>${props.state!.label}<`);
      expect(html).toContain(props.owner!.label);
      // Laid out with start and end only, so it mirrors.
      expect(html).not.toMatch(/\b(ml|mr|pl|pr|left|right)-/);
      expect(html).not.toMatch(/text-(left|right)\b/);
    },
  );

  it("010 AC-3.2 a member's document shows them in their colour; a car's says it's a car", () => {
    const member = render(hebrew, "rtl");
    expect(member).toContain("member-5");
    expect(member).toMatch(/<span aria-hidden="true"[^>]*><span[^>]*role="img"/);
    const car = render(english, "ltr");
    expect(car).toContain('<span class="sr-only">Car</span>');
    expect(car).not.toContain("member-");
  });

  it("010 AC-3.2 an expired document's distance is a warning, in words", () => {
    expect(render(hebrew, "rtl")).toMatch(/text-warning">פג לפני 3 ימים</);
    expect(render(english, "ltr")).not.toContain("text-warning");
  });

  it("a house document with no renewal state shows no owner or state", () => {
    const html = render({ ...english, owner: undefined, state: undefined }, "ltr");
    expect(html).not.toContain("Mazda 3");
    expect(html).not.toContain("Dana has it");
    expect(html).toContain("in 12 days");
  });
});
