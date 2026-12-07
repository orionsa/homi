import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ChecklistCard } from "./ChecklistCard";
import { PhotoPicker } from "./PhotoPicker";

// Spec 002, T008: PhotoPicker and ChecklistCard. Choosing a real picture is
// checked in the gallery's end-to-end tests (tests/e2e/gallery.spec.ts).

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const render = (element: React.ReactElement) => renderToStaticMarkup(element);
const labels = {
  chooseLabel: "Choose a photo",
  changeLabel: "Change photo",
  removeLabel: "Remove",
  unreadableMessage: "That picture can't be read",
};

describe("PhotoPicker", () => {
  it("without a photo: initials and 'choose'; the form gets a file field and a remove flag", () => {
    const html = render(
      <PhotoPicker
        label="Your photo"
        kind="member"
        member={{ name: "Dana Cohen", color: 4 }}
        name="photo"
        {...labels}
      />,
    );
    expect(html).toContain(">Your photo</span>");
    expect(html).toContain('aria-label="Dana Cohen"');
    expect(html).toContain(">Choose a photo</span>");
    expect(html).not.toContain(">Remove</span>");
    expect(html).toContain('accept="image/*"');
    expect(html).toMatch(/<input[^>]*type="file"[^>]*name="photo"/);
    expect(html).toContain('name="photo_remove" value=""');
  });

  it("with a photo: shows it, with 'change' and 'remove'", () => {
    const html = render(
      <PhotoPicker label="Cover photo" kind="cover" photoUrl="/photos/x.webp" {...labels} />,
    );
    expect(html).toContain('src="/photos/x.webp"');
    expect(html).toContain(">Change photo</span>");
    expect(html).toContain(">Remove</span>");
  });
});

describe("ChecklistCard", () => {
  it("002 AC-1.7 lists the steps left, each a link to it", () => {
    const html = render(
      <ChecklistCard
        title="Finish setting up"
        steps={[
          { key: "you", label: "Add your photo", href: "/setup/you" },
          { key: "members", label: "Invite your family", href: "/setup/members" },
        ]}
      />,
    );
    expect(html).toContain(">Finish setting up</h2>");
    expect(html).toContain('href="/setup/you"');
    expect(html).toContain('href="/setup/members"');
    expect(html).toContain("rtl:-scale-x-100");
  });

  it("002 AC-1.7 shows nothing when no step is left", () => {
    expect(render(<ChecklistCard title="Finish setting up" steps={[]} />)).toBe("");
  });
});
