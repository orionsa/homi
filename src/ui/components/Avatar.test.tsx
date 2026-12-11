import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { memberColors } from "../member-colors";
import { Avatar, AvatarStack } from "./Avatar";

describe("Avatar", () => {
  it("AC-3.7 avatar shows initials on member colour", () => {
    for (const color of memberColors) {
      const html = renderToStaticMarkup(<Avatar name="דנה כהן" color={color} />);
      expect(html, String(color)).toContain(`bg-member-${color} `);
      expect(html).toContain("text-member-foreground");
      expect(html).toContain(">דכ<");
    }
    expect(renderToStaticMarkup(<Avatar name="Sam Lee" color={8} />)).toContain(">SL<");
  });

  it("AC-3.6 is announced by the member's name, not the initials", () => {
    const html = renderToStaticMarkup(<Avatar name="Sam Lee" color={3} />);
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Sam Lee"');
    expect(html).toMatch(/aria-hidden="true"[^>]*>SL</);
  });

  it("006 AC-4.2 shows the full name on hover", () => {
    const html = renderToStaticMarkup(<Avatar name="Admin A" color={3} />);
    expect(html).toContain('title="Admin A"');
  });

  it("renders each size", () => {
    const expected = { sm: "size-8", md: "size-10", lg: "size-14" } as const;
    for (const size of ["sm", "md", "lg"] as const) {
      expect(renderToStaticMarkup(<Avatar name="A" color={1} size={size} />)).toContain(
        expected[size],
      );
    }
  });

  it("shows the initials until a photo has loaded", () => {
    // On the server the photo hasn't loaded yet, so the initials are what's sent first.
    const html = renderToStaticMarkup(<Avatar name="Sam Lee" color={2} photoUrl="/photo.png" />);
    expect(html).toContain(">SL<");
  });
});

describe("AvatarStack", () => {
  const members = ["Dana", "Sam", "Noa", "Yossi", "Lee"].map((name, i) => ({
    name,
    color: ((i % 12) + 1) as 1 | 2 | 3 | 4 | 5,
  }));

  it("shows up to max avatars, then +N naming the others for screen readers", () => {
    const html = renderToStaticMarkup(<AvatarStack members={members} max={3} />);
    expect(html.match(/role="img" aria-label="(Dana|Sam|Noa)"/g)).toHaveLength(3);
    expect(html).toContain('aria-label="Yossi, Lee"');
    expect(html).toContain(">+2<");
  });

  it("has no +N when everyone fits", () => {
    expect(renderToStaticMarkup(<AvatarStack members={members.slice(0, 2)} />)).not.toContain("+");
  });
});
