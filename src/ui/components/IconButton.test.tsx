import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ArrowRight, Plus } from "../icons";
import { IconButton, type IconButtonSize, type IconButtonVariant } from "./IconButton";

describe("IconButton", () => {
  it("AC-3.6 is announced by its label", () => {
    const html = renderToStaticMarkup(<IconButton icon={Plus} label="הוספה" />);
    expect(html).toContain('type="button"');
    expect(html).toContain('aria-label="הוספה"');
    expect(html).toContain('aria-hidden="true"'); // the icon itself is decorative
  });

  it("AC-3.6 requires a label (type check)", () => {
    // @ts-expect-error -- an IconButton without a label must not compile.
    const html = renderToStaticMarkup(<IconButton icon={Plus} />);
    expect(html).toContain("<button");
  });

  it("AC-3.6 every size is at least 44 × 44px", () => {
    const expected = { sm: "size-11", md: "size-12", lg: "size-14" };
    for (const size of ["sm", "md", "lg"] as IconButtonSize[]) {
      expect(
        renderToStaticMarkup(<IconButton icon={Plus} label="x" size={size} />),
        size,
      ).toContain(expected[size]);
    }
  });

  it("renders every variant", () => {
    for (const variant of ["primary", "secondary", "ghost"] as IconButtonVariant[]) {
      const html = renderToStaticMarkup(<IconButton icon={Plus} label="x" variant={variant} />);
      expect(html.includes("bg-accent"), variant).toBe(variant === "primary");
    }
  });

  it("AC-3.2 mirrors directional icons in right-to-left only", () => {
    expect(renderToStaticMarkup(<IconButton icon={ArrowRight} label="Next" />)).toContain(
      "rtl:-scale-x-100",
    );
    expect(renderToStaticMarkup(<IconButton icon={Plus} label="Add" />)).not.toContain(
      "rtl:-scale-x-100",
    );
  });
});
