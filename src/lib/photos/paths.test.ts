import { describe, expect, it } from "vitest";

import {
  houseCoverPath,
  isPhotoPath,
  isPhotoType,
  memberPhotoPath,
  photoTypeOf,
  photoUrl,
} from "./paths";

const HOUSE = "11111111-0000-4000-8000-000000000001";
const MEMBER = "aaaaaaaa-0000-4000-8000-000000000001";
const FILE = "0f0f0f0f-0000-4000-8000-000000000009";

describe("photo paths", () => {
  it("builds member and cover paths the database accepts", () => {
    const member = memberPhotoPath(HOUSE, MEMBER, "image/webp", FILE);
    expect(member).toBe(`${HOUSE}/members/${MEMBER}/${FILE}.webp`);
    expect(isPhotoPath(member)).toBe(true);
    const cover = houseCoverPath(HOUSE, "image/jpeg", FILE);
    expect(cover).toBe(`${HOUSE}/house/${FILE}.jpg`);
    expect(isPhotoPath(cover)).toBe(true);
  });

  it("refuses anything else, including ways out of the folder", () => {
    for (const path of [
      "",
      `${HOUSE}/house/${FILE}.png`,
      `${HOUSE}/house/../${FILE}.jpg`,
      `${HOUSE}/members/${FILE}.jpg`,
      `${HOUSE}/members/${MEMBER}/x/${FILE}.jpg`,
      `not-a-house/house/${FILE}.jpg`,
      `/${HOUSE}/house/${FILE}.jpg`,
      `${HOUSE}/house/${FILE}.jpg?x=1`,
    ]) {
      expect(isPhotoPath(path), path).toBe(false);
    }
  });

  it("serves photos from the app's own address, and nothing for other paths", () => {
    const path = houseCoverPath(HOUSE, "image/webp", FILE);
    expect(photoUrl(path)).toBe(`/photos/${path}`);
    expect(photoUrl(null)).toBeUndefined();
    expect(photoUrl("https://example.com/x.jpg")).toBeUndefined();
  });

  it("knows the two stored types", () => {
    expect(isPhotoType("image/webp")).toBe(true);
    expect(isPhotoType("image/jpeg")).toBe(true);
    expect(isPhotoType("image/png")).toBe(false);
    expect(isPhotoType("toString")).toBe(false);
    expect(photoTypeOf(`${HOUSE}/house/${FILE}.webp`)).toBe("image/webp");
    expect(photoTypeOf(`${HOUSE}/house/${FILE}.jpg`)).toBe("image/jpeg");
  });
});
