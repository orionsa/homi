import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Plus } from "../icons";
import { memberColors } from "../member-colors";
import { Chip, type ChipTone } from "./Chip";

describe("Chip", () => {
  it("renders every tone with token colours", () => {
    const expected = {
      neutral: "bg-muted",
      accent: "text-accent",
      success: "text-success",
      warning: "text-warning",
      danger: "text-danger",
      info: "text-info",
      estimate: "border-dashed",
    };
    for (const tone of Object.keys(expected) as ChipTone[]) {
      expect(renderToStaticMarkup(<Chip tone={tone}>x</Chip>), tone).toContain(expected[tone]);
    }
  });

  it("FR-016 supports all 12 member colours with white text", () => {
    for (const color of memberColors) {
      const html = renderToStaticMarkup(<Chip memberColor={color}>Dana</Chip>);
      expect(html, String(color)).toContain(`bg-member-${color}`);
      expect(html).toContain("text-member-foreground");
    }
  });

  it("AC-3.4 selected chips use the house accent colour", () => {
    expect(renderToStaticMarkup(<Chip selected>x</Chip>)).toContain("bg-accent");
    expect(renderToStaticMarkup(<Chip>x</Chip>)).not.toContain("bg-accent");
  });

  it("AC-3.6 the remove button is named and 44 × 44", () => {
    const html = renderToStaticMarkup(
      <Chip onRemove={() => {}} removeLabel="Remove Dana">
        Dana
      </Chip>,
    );
    expect(html).toContain('<button type="button" aria-label="Remove Dana"');
    expect(html).toContain("size-11");
  });

  it("AC-3.6 a removable chip needs a remove label (type check)", () => {
    // @ts-expect-error -- onRemove without removeLabel must not compile.
    const html = renderToStaticMarkup(<Chip onRemove={() => {}}>Dana</Chip>);
    expect(html).toContain("<button");
  });

  it("can't be both a tone and a member colour (type check), and shows an icon", () => {
    renderToStaticMarkup(
      // @ts-expect-error -- tone and memberColor together must not compile.
      <Chip tone="accent" memberColor={1}>
        x
      </Chip>,
    );
    expect(renderToStaticMarkup(<Chip icon={Plus}>x</Chip>)).toContain("<svg");
  });
});
