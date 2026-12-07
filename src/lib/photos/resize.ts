import { MAX_PHOTO_BYTES, MAX_PHOTO_SIDE, type PhotoKind, type PhotoType } from "./paths";

/**
 * Making a picture smaller on the phone, before it's uploaded (spec 002, T006;
 * research R9; constitution: photos under 300 KB). Browser only.
 *
 * The browser decodes the picture (turned the right way up), draws it at most
 * 512 px (a member's photo) or 1600 px (a cover photo) on its longest side,
 * and saves it as WebP, or as JPEG where the browser can't make WebP (Safari),
 * lowering the quality until it's under 300 KB. iPhones hand the page a JPEG
 * of HEIC photos, because the file input asks for images.
 */

/** The picture couldn't be read (not a picture, or a type the browser can't open). */
export class UnreadablePhotoError extends Error {
  constructor() {
    super("The picture couldn't be read.");
    this.name = "UnreadablePhotoError";
  }
}

/** The size to draw at: the same shape, at most `maxSide` on the longest side, never enlarged. */
export function fitWithin(
  width: number,
  height: number,
  maxSide: number,
): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Qualities tried, best first. */
export const QUALITIES = [0.85, 0.75, 0.65, 0.55, 0.45] as const;

/**
 * The first encoding under the limit: WebP at falling quality, or JPEG if the
 * browser hands back something other than WebP. `encode` is the canvas's own
 * (tests pass a stand-in).
 */
export async function encodeUnderLimit(
  encode: (type: PhotoType, quality: number) => Promise<Blob | null>,
  limit: number = MAX_PHOTO_BYTES,
): Promise<Blob> {
  let type: PhotoType = "image/webp";
  for (const quality of QUALITIES) {
    let blob = await encode(type, quality);
    if (type === "image/webp" && blob?.type !== "image/webp") {
      type = "image/jpeg";
      blob = await encode(type, quality);
    }
    if (blob && blob.type === type && blob.size > 0 && blob.size <= limit) return blob;
  }
  throw new UnreadablePhotoError();
}

/**
 * If even the lowest quality is too big (a very detailed picture), it's
 * tried again smaller: these fractions of the longest side allowed.
 */
export const SMALLER_SIZES = [1, 0.75, 0.5] as const;

/** Shrinks a chosen picture for storing as a member's photo or the house's cover. */
export async function shrinkPhoto(file: Blob, kind: PhotoKind): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new UnreadablePhotoError();
  }
  try {
    for (const fraction of SMALLER_SIZES) {
      const size = fitWithin(bitmap.width, bitmap.height, MAX_PHOTO_SIDE[kind] * fraction);
      const canvas = document.createElement("canvas");
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext("2d");
      if (!context) throw new UnreadablePhotoError();
      context.drawImage(bitmap, 0, 0, size.width, size.height);
      try {
        return await encodeUnderLimit(
          (type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality)),
        );
      } catch {
        // Too big even at the lowest quality: try smaller.
      }
    }
    throw new UnreadablePhotoError();
  } finally {
    bitmap.close();
  }
}
