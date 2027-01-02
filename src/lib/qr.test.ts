import { describe, expect, it, vi } from "vitest";

import { qrCode } from "./qr";

vi.mock("server-only", () => ({}));

describe("qrCode", () => {
  it("016 AC-1.4 draws an address as squares, with a quiet edge around them", () => {
    const { path, size } = qrCode("https://t.me/made_up_bot?start=abc");
    expect(path).toMatch(/^(M\d+ \d+h\d+v1h-\d+z)+$/);
    const xs = [...path.matchAll(/M(\d+) (\d+)h(\d+)/g)].map(([, x, y, w]) => [
      Number(x),
      Number(x) + Number(w),
      Number(y),
    ]);
    expect(Math.min(...xs.map(([x]) => x!))).toBe(4);
    expect(Math.max(...xs.map(([, end]) => end!))).toBe(size - 4);
    expect(Math.min(...xs.map(([, , y]) => y!))).toBe(4);
  });
});
