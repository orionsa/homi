/**
 * The home-screen icons (spec 001, T035, research R7): PNG files in
 * public/icons/ (and src/app/apple-icon.png), made from the Homi logo drawings in docs/brand/ by
 * `npm run icons` (scripts/make-icons.ts). Used by the manifest
 * (src/app/manifest.ts).
 *
 * No imports, so the icon script can read this file with plain Node too.
 */

export type AppIcon = {
  /** Where it's written, under public/ (so it's served from /icons/…). */
  file: string;
  /** The logo drawing it's made from. */
  source: string;
  size: number;
  /** "any": the rounded tile, as drawn. "maskable": full-bleed, for the phone to crop to its own shape. */
  purpose: "any" | "maskable";
};

/** In the manifest, for Android and the install prompt (192 and 512 px are required). */
export const MANIFEST_ICONS: AppIcon[] = [
  {
    file: "public/icons/icon-192.png",
    source: "docs/brand/homi-icon.svg",
    size: 192,
    purpose: "any",
  },
  {
    file: "public/icons/icon-512.png",
    source: "docs/brand/homi-icon.svg",
    size: 512,
    purpose: "any",
  },
  {
    file: "public/icons/maskable-192.png",
    source: "docs/brand/homi-icon-maskable.svg",
    size: 192,
    purpose: "maskable",
  },
  {
    file: "public/icons/maskable-512.png",
    source: "docs/brand/homi-icon-maskable.svg",
    size: 512,
    purpose: "maskable",
  },
];

/**
 * The iPhone home-screen icon: a full square, because iOS rounds the corners
 * itself and would show transparent corners as black. It's Next.js's
 * `apple-icon` file, which Next.js links from every page (served at
 * /apple-icon.png), as it does src/app/icon.svg for the browser tab.
 */
export const APPLE_TOUCH_ICON: AppIcon = {
  file: "src/app/apple-icon.png",
  source: "docs/brand/homi-icon-maskable.svg",
  size: 180,
  purpose: "any",
};

export const APP_ICONS: AppIcon[] = [...MANIFEST_ICONS, APPLE_TOUCH_ICON];

/** The address a manifest icon is served from ("public/icons/x.png" → "/icons/x.png"). */
export function iconUrl(icon: AppIcon): string {
  return icon.file.replace(/^public/, "");
}

/** A PNG's width and height, read from its header; null if it isn't a PNG. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } | null {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24 || signature.some((byte, index) => bytes[index] !== byte)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}
