import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ArrowLeft, Plus } from "../icons";
import { Button, type ButtonSize, type ButtonVariant } from "./Button";

const variants: ButtonVariant[] = ["primary", "secondary", "ghost", "danger"];
const sizes: ButtonSize[] = ["sm", "md", "lg"];

describe("Button", () => {
  it("renders every variant × size as a real button with its text as the accessible name", () => {
    for (const variant of variants) {
      for (const size of sizes) {
        const html = renderToStaticMarkup(
          <Button variant={variant} size={size}>
            שמירה
          </Button>,
        );
        expect(html, `${variant} ${size}`).toContain('type="button"');
        expect(html).toContain("<span>שמירה</span>");
      }
    }
  });

  it("AC-3.4 only the primary variant uses the house accent colour", () => {
    for (const variant of variants) {
      const html = renderToStaticMarkup(<Button variant={variant}>x</Button>);
      expect(html.includes("bg-accent"), variant).toBe(variant === "primary");
    }
    expect(renderToStaticMarkup(<Button variant="danger">x</Button>)).toContain("bg-danger");
  });

  it("AC-3.6 every size has a tap area of at least 44px", () => {
    const minimum = { sm: "min-h-11", md: "min-h-12", lg: "min-h-14" };
    for (const size of sizes) {
      expect(renderToStaticMarkup(<Button size={size}>x</Button>), size).toContain(minimum[size]);
    }
  });

  it("AC-3.6 can be disabled; loading blocks presses and is announced as busy", () => {
    expect(renderToStaticMarkup(<Button disabled>x</Button>)).toContain('disabled=""');
    const loading = renderToStaticMarkup(<Button loading>x</Button>);
    expect(loading).toContain('disabled=""');
    expect(loading).toContain('aria-busy="true"');
    expect(loading).toContain("animate-spin");
    expect(loading).toContain("<span>x</span>");
  });

  it("AC-3.2 puts the icon at the start and mirrors directional icons in right-to-left", () => {
    const back = renderToStaticMarkup(<Button icon={ArrowLeft}>Back</Button>);
    expect(back.indexOf("<svg")).toBeLessThan(back.indexOf("<span>Back"));
    expect(back).toContain("rtl:-scale-x-100");
    expect(back).toContain('aria-hidden="true"');
    expect(renderToStaticMarkup(<Button icon={Plus}>Add</Button>)).not.toContain(
      "rtl:-scale-x-100",
    );
  });

  it("supports fullWidth and submit buttons", () => {
    const html = renderToStaticMarkup(
      <Button fullWidth type="submit">
        x
      </Button>,
    );
    expect(html).toContain('type="submit"');
    expect(html).toContain("w-full");
  });

  it("with href it's a link that looks like a button", () => {
    const html = renderToStaticMarkup(
      <Button href="/profile" variant="secondary" icon={ArrowLeft}>
        Profile
      </Button>,
    );
    expect(html).toMatch(/^<a /);
    expect(html).toContain('href="/profile"');
    expect(html).toContain("min-h-12");
    expect(html).toContain("<span>Profile</span>");
    expect(html).not.toContain("type=");
  });

  it("a link out of Homi opens in a new tab without telling it where it came from", () => {
    const html = renderToStaticMarkup(
      <Button href="https://example.com/" external="new-tab">
        Open
      </Button>,
    );
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(
      renderToStaticMarkup(
        <Button href="/google/connect" external="same-tab">
          Connect
        </Button>,
      ),
    ).not.toContain("target=");
  });

  it("a show-and-hide button says whether its part is shown", () => {
    const html = renderToStaticMarkup(
      <Button variant="ghost" expanded={false} controls="details">
        More details
      </Button>,
    );
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-controls="details"');
  });
});
