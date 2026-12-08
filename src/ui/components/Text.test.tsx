import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Text, type TextTone, type TextVariant } from "./Text";

const variants: TextVariant[] = ["display", "title", "subtitle", "body", "caption", "label"];
const tones: TextTone[] = ["default", "muted", "danger", "success", "accent"];

describe("Text", () => {
  it("renders every variant with its type size and a sensible element", () => {
    const expected = {
      display: "h1",
      title: "h2",
      subtitle: "h3",
      body: "p",
      caption: "p",
      label: "span",
    };
    for (const variant of variants) {
      const html = renderToStaticMarkup(<Text variant={variant}>שלום</Text>);
      expect(html, variant).toMatch(new RegExp(`^<${expected[variant]} `));
      expect(html, variant).toContain(`text-${variant}`);
      expect(html, variant).toContain(">שלום<");
    }
  });

  it("renders every tone with its token colour", () => {
    const expected = {
      default: "text-foreground",
      muted: "text-muted-foreground",
      danger: "text-danger",
      success: "text-success",
      accent: "text-accent",
    };
    for (const tone of tones) {
      expect(renderToStaticMarkup(<Text tone={tone}>x</Text>), tone).toContain(expected[tone]);
    }
  });

  it("AC-3.2 aligns to the start of the line, so it mirrors in right-to-left", () => {
    expect(renderToStaticMarkup(<Text>x</Text>)).toContain("text-start");
  });

  it("supports weight, as, truncate and a label's htmlFor", () => {
    const html = renderToStaticMarkup(
      <Text variant="label" as="label" htmlFor="name" weight="bold" truncate>
        Name
      </Text>,
    );
    expect(html).toMatch(/^<label for="name" /);
    expect(html).toContain("font-bold");
    expect(html).toContain("truncate");
  });

  it("userText keeps typed text in its own direction, without changing other text", () => {
    // Manual test 2026-12-08: a Hebrew name on the English home screen was cut
    // and ordered as if it were English.
    const cut = renderToStaticMarkup(
      <Text truncate userText>
        שם בית ארוך
      </Text>,
    );
    expect(cut).toContain(
      '<span dir="auto" class="inline-block max-w-full truncate align-top">שם בית ארוך</span>',
    );
    expect(renderToStaticMarkup(<Text userText>Dana</Text>)).toContain("<bdi>Dana</bdi>");
    const plain = renderToStaticMarkup(<Text truncate>Dana</Text>);
    expect(plain).not.toContain("dir=");
    expect(plain).not.toContain("<bdi>");
  });
});
