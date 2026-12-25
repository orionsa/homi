import { describe, expect, it } from "vitest";

import { galleryPreview } from "./gallery-preview";

describe("galleryPreview", () => {
  it("reads the gallery's language, theme and palette from its address", () => {
    expect(galleryPreview("/dev/ui?lang=en&theme=dark&palette=rose", false)).toEqual({
      locale: "en",
      theme: "dark",
      palette: "rose",
    });
  });

  it("012 AC-4.4 reads the look, or today's design, from the address", () => {
    expect(galleryPreview("/dev/ui?look=night", false)).toEqual({ look: "night" });
    expect(galleryPreview("/dev/ui?look=current&palette=rose", false)).toEqual({
      look: "current",
      palette: "rose",
    });
    expect(galleryPreview("/dev/ui?look=sunset", false)).toEqual({});
    expect(galleryPreview("/dev/ui?look=night", true)).toEqual({});
  });

  it("leaves out what the address doesn't ask for, or asks for wrongly", () => {
    expect(galleryPreview("/dev/ui", false)).toEqual({});
    expect(galleryPreview("/dev/ui?lang=fr&theme=pink&palette=teal", false)).toEqual({
      palette: "teal",
    });
  });

  it("AC-3.5 never applies in production", () => {
    expect(galleryPreview("/dev/ui?lang=en&theme=dark&palette=rose", true)).toEqual({});
  });

  it("applies to the gallery only, not to other pages", () => {
    expect(galleryPreview("/?lang=en", false)).toEqual({});
    expect(galleryPreview("/profile?theme=dark", false)).toEqual({});
    expect(galleryPreview("/dev/ui/more?lang=en", false)).toEqual({});
    expect(galleryPreview(null, false)).toEqual({});
  });
});
