import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MemberRow } from "./MemberRow";

describe("MemberRow", () => {
  it("shows the name and detail, with the avatar hidden from screen readers", () => {
    const html = renderToStaticMarkup(<MemberRow name="Dana Levi" color={3} detail="Admin" />);
    expect(html).toContain("Dana Levi");
    expect(html).toContain("Admin");
    expect(html).toMatch(/<span aria-hidden="true"[^>]*><span[^>]*role="img"/);
    expect(html).not.toContain("<a ");
  });

  it("with href, the whole row is a link with an arrow that turns in right-to-left", () => {
    const html = renderToStaticMarkup(<MemberRow name="Noa" color={5} href="/members/1" />);
    expect(html).toMatch(/^<a [^>]*href="\/members\/1"/);
    expect(html).toContain("min-h-11");
    expect(html).toContain("rtl:-scale-x-100");
  });

  it("keeps a typed name in its own direction", () => {
    const html = renderToStaticMarkup(<MemberRow name="דנה" color={3} />);
    expect(html).toContain(
      '<span dir="auto" class="inline-block max-w-full truncate align-top">דנה</span>',
    );
  });
});
