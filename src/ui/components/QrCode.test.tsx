import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { QrCode } from "./QrCode";

describe("QrCode", () => {
  it("016 AC-1.4 is one named picture, dark on white in every theme", () => {
    const html = renderToStaticMarkup(<QrCode path="M4 4h2v1h-2z" size={33} label="Scan me" />);
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Scan me"');
    expect(html).toContain('viewBox="0 0 33 33"');
    expect(html).toContain("bg-scan-paper text-scan-ink");
  });
});
