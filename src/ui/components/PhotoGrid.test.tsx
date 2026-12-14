import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PhotoGrid } from "./PhotoGrid";

const render = (element: React.ReactElement) => renderToStaticMarkup(element);
const noop = () => {};

const photos = [1, 2, 3, 4].map((number) => ({
  id: `p${number}`,
  url: `/photos/house/tasks/task/${number}.webp`,
  label: `Photo ${number} of 4`,
  removeLabel: `Remove photo ${number}`,
}));

describe("PhotoGrid", () => {
  it("shows thumbnails three to a row, each a button named by its photo", () => {
    const html = render(<PhotoGrid photos={photos} closeLabel="Close" />);
    expect(html).toContain("grid-cols-3");
    expect(html.match(/<img /g)).toHaveLength(4);
    for (const photo of photos) expect(html).toContain(`aria-label="${photo.label}"`);
  });

  it("007 AC-7.4 each remove button names its photo", () => {
    const html = render(<PhotoGrid photos={photos} onRemove={noop} closeLabel="Close" />);
    for (const number of [1, 2, 3, 4])
      expect(html).toContain(`aria-label="Remove photo ${number}"`);
  });

  it("has no remove buttons without onRemove, and no add tile without add", () => {
    const html = render(<PhotoGrid photos={photos} closeLabel="Close" />);
    expect(html).not.toContain("Remove photo");
    expect(html).not.toContain("Add photo");
  });

  it("offers an Add photo tile at the end, which can be turned off", () => {
    const add = { label: "Add photo", onAdd: noop };
    const html = render(<PhotoGrid photos={photos} add={add} closeLabel="Close" />);
    expect(html.lastIndexOf("Add photo")).toBeGreaterThan(html.lastIndexOf("<img "));
    expect(
      render(<PhotoGrid photos={[]} add={{ ...add, disabled: true }} closeLabel="Close" />),
    ).toMatch(/<button[^>]*disabled=""/);
  });
});
