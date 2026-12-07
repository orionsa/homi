import { describe, expect, it, vi } from "vitest";

import { MAX_PHOTO_BYTES } from "./paths";
import { encodeUnderLimit, fitWithin, QUALITIES, UnreadablePhotoError } from "./resize";

describe("fitWithin", () => {
  it("keeps the shape and makes the longest side at most the limit", () => {
    expect(fitWithin(4032, 3024, 512)).toEqual({ width: 512, height: 384 });
    expect(fitWithin(3024, 4032, 1600)).toEqual({ width: 1200, height: 1600 });
  });

  it("never makes a small picture bigger", () => {
    expect(fitWithin(300, 200, 512)).toEqual({ width: 300, height: 200 });
  });
});

/** A stand-in canvas: makes blobs of a size that shrinks with quality. */
function canvasThatMakes(types: { webp: boolean }, bytesAt: (quality: number) => number) {
  return vi.fn(async (type: string, quality: number) => {
    const actual = type === "image/webp" && !types.webp ? "image/png" : type;
    return new Blob([new Uint8Array(bytesAt(quality))], { type: actual });
  });
}

describe("encodeUnderLimit", () => {
  it("002 AC-4.4 saves WebP at the best quality that fits under 300 KB", async () => {
    const encode = canvasThatMakes({ webp: true }, (q) => (q > 0.7 ? MAX_PHOTO_BYTES + 1 : 1000));
    const blob = await encodeUnderLimit(encode);
    expect(blob.type).toBe("image/webp");
    expect(blob.size).toBeLessThanOrEqual(MAX_PHOTO_BYTES);
    expect(encode).toHaveBeenLastCalledWith("image/webp", 0.65);
  });

  it("002 AC-4.4 falls back to JPEG where the browser can't make WebP (Safari)", async () => {
    const encode = canvasThatMakes({ webp: false }, () => 50_000);
    const blob = await encodeUnderLimit(encode);
    expect(blob.type).toBe("image/jpeg");
    expect(encode).toHaveBeenCalledWith("image/jpeg", QUALITIES[0]);
  });

  it("gives up when nothing fits, rather than storing a big file", async () => {
    const encode = canvasThatMakes({ webp: true }, () => MAX_PHOTO_BYTES + 1);
    await expect(encodeUnderLimit(encode)).rejects.toBeInstanceOf(UnreadablePhotoError);
  });
});
