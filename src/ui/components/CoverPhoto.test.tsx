import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CoverPhoto } from "./CoverPhoto";

describe("CoverPhoto", () => {
  it("shows the picture wide and cropped, as decoration (empty alt text)", () => {
    const html = renderToStaticMarkup(<CoverPhoto src="/photos/h/house/1.webp" />);
    expect(html).toContain('src="/photos/h/house/1.webp"');
    expect(html).toContain('alt=""');
    expect(html).toContain("aspect-[3/1]");
    expect(html).toContain("object-cover");
  });
});
