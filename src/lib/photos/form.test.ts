import { describe, expect, it, vi } from "vitest";

import { photoChoice } from "./form";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));

const form = (entries: [string, string | Blob][]) => {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
};

describe("photoChoice", () => {
  it("reads a new picture, a removal, or no change", () => {
    const picture = new File(["x"], "photo.webp", { type: "image/webp" });
    expect(photoChoice(form([["photo", picture]]), "photo").kind).toBe("new");
    expect(photoChoice(form([["photo_remove", "1"]]), "photo")).toEqual({ kind: "remove" });
    expect(photoChoice(form([["photo_remove", ""]]), "photo")).toEqual({ kind: "keep" });
    // An empty file field (nothing chosen) is no change.
    expect(photoChoice(form([["photo", new File([], "")]]), "photo")).toEqual({ kind: "keep" });
  });

  it("002 AC-4.4 refuses a file that isn't a small WebP or JPEG", () => {
    const png = new File(["x"], "photo.png", { type: "image/png" });
    expect(() => photoChoice(form([["photo", png]]), "photo")).toThrow();
  });
});
