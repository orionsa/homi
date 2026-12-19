import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FileRow, type FileRowProps } from "./FileRow";

const render = (props: FileRowProps, dir: "rtl" | "ltr") =>
  renderToStaticMarkup(
    <div dir={dir}>
      <FileRow {...props} />
    </div>,
  );

const noop = () => {};

const english: FileRowProps = {
  kind: "pdf",
  name: "car-policy-2027.pdf",
  size: "1.2 MB",
  open: { label: "Open", href: "/document-files/a/documents/b/c.pdf" },
  replace: { label: "Replace", onReplace: noop },
  remove: { label: "Remove", onRemove: noop },
};

const hebrew: FileRowProps = {
  kind: "photo",
  name: "קבלה-מקרר.jpg",
  size: "240 KB",
  open: { label: "פתיחה", href: "/document-files/a/documents/b/d.jpg" },
  replace: { label: "החלפה", onReplace: noop },
  remove: { label: "הסרה", onRemove: noop },
};

describe("FileRow", () => {
  it.each<["ltr" | "rtl", FileRowProps]>([
    ["ltr", english],
    ["rtl", hebrew],
  ])(
    "010 AC-1.5 FileRow shows the file's name and size and opens it in a new tab (%s)",
    (dir, props) => {
      const html = render(props, dir);
      expect(html).toContain(`<bdi>${props.name}</bdi>`);
      expect(html).toContain(props.size);
      // "Open" is a link to Homi's own address, in a new tab, telling it nothing.
      expect(html).toContain(`href="${props.open!.href}"`);
      expect(html).toContain('target="_blank"');
      expect(html).toContain('rel="noopener noreferrer"');
      expect(html).toContain(`<span>${props.open!.label}</span>`);
      // Laid out with start and end only, so it mirrors.
      expect(html).not.toMatch(/\b(ml|mr|pl|pr|left|right)-/);
      expect(html).not.toMatch(/text-(left|right)\b/);
    },
  );

  it.each<["ltr" | "rtl", FileRowProps]>([
    ["ltr", english],
    ["rtl", hebrew],
  ])("010 AC-6.4 FileRow offers Replace and Remove (%s)", (dir, props) => {
    const html = render(props, dir);
    expect(html.match(/<button /g)).toHaveLength(2);
    expect(html).toContain(props.replace!.label);
    expect(html).toContain(props.remove!.label);
  });

  it("shows only the buttons given; a PDF and a photo have different icons", () => {
    const bare = render({ kind: "pdf", name: "a.pdf", size: "1 KB" }, "ltr");
    expect(bare).not.toContain("<a ");
    expect(bare).not.toContain("<button");
    const photo = render({ kind: "photo", name: "a.jpg", size: "1 KB" }, "ltr");
    expect(photo).not.toBe(bare.replace("a.pdf", "a.jpg"));
  });
});
