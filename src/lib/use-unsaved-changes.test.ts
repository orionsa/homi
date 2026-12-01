import { describe, expect, it } from "vitest";

import { isInAppNavigation } from "./use-unsaved-changes";

const here = { origin: "https://homi.example", pathname: "/profile", search: "" };
const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
const link = (href: string, target = "", download = false) => ({
  href,
  target,
  hasAttribute: (name: string) => name === "download" && download,
});

describe("isInAppNavigation", () => {
  it("is true for a plain click to another page of this site", () => {
    expect(isInAppNavigation(link("https://homi.example/"), click, here)).toBe(true);
    expect(isInAppNavigation(link("/tasks?x=1"), click, here)).toBe(true);
  });

  it("ignores new tabs, downloads, other sites and the same page", () => {
    expect(isInAppNavigation(link("/tasks", "_blank"), click, here)).toBe(false);
    expect(isInAppNavigation(link("/file.pdf", "", true), click, here)).toBe(false);
    expect(isInAppNavigation(link("https://elsewhere.example/"), click, here)).toBe(false);
    expect(isInAppNavigation(link("/profile#top"), click, here)).toBe(false);
    expect(isInAppNavigation(link("/tasks"), { ...click, metaKey: true }, here)).toBe(false);
    expect(isInAppNavigation(link("/tasks"), { ...click, button: 1 }, here)).toBe(false);
  });
});
