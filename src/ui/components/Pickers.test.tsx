import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ColorPicker } from "./ColorPicker";
import { EmojiPicker } from "./EmojiPicker";
import { LookPicker } from "./LookPicker";
import { PalettePicker } from "./PalettePicker";
import { Steps } from "./Steps";

// Spec 002, T007: the pickers and Steps. Choosing with a finger or the arrow
// keys is checked in the gallery's end-to-end tests (tests/e2e/gallery.spec.ts).

const render = (element: React.ReactElement) => renderToStaticMarkup(element);
const noop = () => {};

describe("ColorPicker", () => {
  const html = render(
    <ColorPicker
      legend="Your colour"
      value={3}
      onChange={noop}
      colorName={(c) => `Colour ${c}`}
      name="color"
    />,
  );

  it("is one named group of 12 radio buttons, sent under the form name", () => {
    expect(html).toContain("<fieldset");
    expect(html).toMatch(/<legend[^>]*>Your colour<\/legend>/);
    expect(html.match(/type="radio"/g)).toHaveLength(12);
    expect(html.match(/name="color"/g)).toHaveLength(12);
  });

  it("names each colour for screen readers and marks the chosen one", () => {
    expect(html).toContain('aria-label="Colour 1"');
    expect(html).toContain('aria-label="Colour 12"');
    expect(html).toMatch(/<input(?=[^>]*value="3")(?=[^>]*checked="")[^>]*>/);
    expect(html.match(/checked=""/g)).toHaveLength(1);
  });

  it("gives every colour a 44 × 44 tap area", () => {
    expect(html.match(/<label class="[^"]*size-11/g)).toHaveLength(12);
  });
});

describe("PalettePicker", () => {
  const html = render(
    <PalettePicker
      legend="Colour"
      value="rose"
      onChange={noop}
      paletteName={(p) => p.toUpperCase()}
    />,
  );

  it("shows the 6 palettes, each in its own accent colour and named", () => {
    expect(html.match(/type="radio"/g)).toHaveLength(6);
    for (const palette of ["teal", "indigo", "rose", "amber", "emerald", "slate"]) {
      expect(html).toContain(`data-palette="${palette}"`);
      expect(html).toContain(`>${palette.toUpperCase()}</span>`);
    }
    expect(html).toMatch(/<input(?=[^>]*value="rose")(?=[^>]*checked="")[^>]*>/);
  });
});

describe("LookPicker (spec 012, T013)", () => {
  const html = render(
    <LookPicker
      legend="House colours"
      value="night"
      onChange={noop}
      lookName={(look) => look.toUpperCase()}
      name="look"
    />,
  );

  it("012 AC-2.1 shows both looks, each in its own colours and named, with the house's marked", () => {
    expect(html).toMatch(/<legend[^>]*>House colours<\/legend>/);
    expect(html.match(/type="radio"/g)).toHaveLength(2);
    expect(html.match(/name="look"/g)).toHaveLength(2);
    for (const look of ["ocean", "night"]) {
      expect(html).toContain(`data-look="${look}"`);
      expect(html).toContain(`>${look.toUpperCase()}</span>`);
    }
    expect(html).toMatch(/<input(?=[^>]*value="night")(?=[^>]*checked="")[^>]*>/);
    expect(html.match(/checked=""/g)).toHaveLength(1);
  });
});

describe("EmojiPicker", () => {
  const props = {
    legend: "Emoji",
    onChange: noop,
    noneLabel: "None",
    otherLabel: "Or type any emoji",
    invalidMessage: "One emoji only",
    name: "emoji",
  };

  it("offers none plus 24 suggestions, and sends the choice under the form name", () => {
    const html = render(<EmojiPicker {...props} value="🌳" />);
    expect(html.match(/type="radio"/g)).toHaveLength(25);
    expect(html).toContain('aria-label="None"');
    expect(html).toContain('<input type="hidden" name="emoji" value="🌳"/>');
  });

  it("puts an emoji that isn't a suggestion in the typing field", () => {
    const html = render(<EmojiPicker {...props} value="🇮🇱" />);
    expect(html).toMatch(/<input[^>]*value="🇮🇱"/);
    expect(html).not.toContain("One emoji only");
  });

  it("sends nothing for no emoji", () => {
    expect(render(<EmojiPicker {...props} value={null} />)).toContain(
      '<input type="hidden" name="emoji" value=""/>',
    );
  });
});

describe("Steps", () => {
  it("says where you are and fills one bar per step done", () => {
    const html = render(<Steps current={2} total={3} label="Step 2 of 3" />);
    expect(html).toContain(">Step 2 of 3</p>");
    expect(html.match(/bg-accent/g)).toHaveLength(2);
    expect(html.match(/bg-muted/g)).toHaveLength(1);
  });
});
