import { describe, expect, it, vi } from "vitest";

import { MAX_PHOTO_BYTES } from "./paths";
import { fetchGooglePicture, googlePictureUrl, photoFileSchema } from "./storage";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));

describe("photoFileSchema", () => {
  it("002 AC-4.4 accepts WebP and JPEG up to 300 KB, and nothing else", () => {
    expect(photoFileSchema.safeParse(new Blob(["x"], { type: "image/webp" })).success).toBe(true);
    expect(
      photoFileSchema.safeParse(new Blob([new Uint8Array(MAX_PHOTO_BYTES)], { type: "image/jpeg" }))
        .success,
    ).toBe(true);
    expect(
      photoFileSchema.safeParse(
        new Blob([new Uint8Array(MAX_PHOTO_BYTES + 1)], { type: "image/jpeg" }),
      ).success,
    ).toBe(false);
    expect(photoFileSchema.safeParse(new Blob(["x"], { type: "image/png" })).success).toBe(false);
    expect(photoFileSchema.safeParse(new Blob([], { type: "image/webp" })).success).toBe(false);
  });
});

describe("googlePictureUrl", () => {
  it("asks Google's picture host for 512 px", () => {
    expect(
      googlePictureUrl({ avatar_url: "https://lh3.googleusercontent.com/a/ACg8abc=s96-c" }),
    ).toBe("https://lh3.googleusercontent.com/a/ACg8abc=s512-c");
    expect(googlePictureUrl({ picture: "https://lh3.googleusercontent.com/a/xyz" })).toBe(
      "https://lh3.googleusercontent.com/a/xyz=s512-c",
    );
  });

  it("refuses any other host, plain http, and missing or odd values", () => {
    for (const metadata of [
      { avatar_url: "https://example.com/a.jpg" },
      { avatar_url: "https://googleusercontent.com.example.com/a" },
      { avatar_url: "http://lh3.googleusercontent.com/a/x" },
      { avatar_url: "not a url" },
      { avatar_url: 42 },
      {},
      null,
      "https://lh3.googleusercontent.com/a/x",
    ]) {
      expect(googlePictureUrl(metadata), JSON.stringify(metadata)).toBeNull();
    }
  });
});

describe("fetchGooglePicture", () => {
  const respond = (body: BodyInit, type: string, status = 200) =>
    vi.fn(async () => new Response(body, { status, headers: { "Content-Type": type } }));

  it("returns a small JPEG", async () => {
    const picture = await fetchGooglePicture(
      "https://lh3.googleusercontent.com/a/x",
      respond("jpg", "image/jpeg"),
    );
    expect(picture?.type).toBe("image/jpeg");
    expect(picture?.size).toBe(3);
  });

  it("returns nothing for errors, other types, or pictures over 300 KB", async () => {
    const url = "https://lh3.googleusercontent.com/a/x";
    expect(await fetchGooglePicture(url, respond("x", "image/jpeg", 404))).toBeNull();
    expect(await fetchGooglePicture(url, respond("x", "image/png"))).toBeNull();
    expect(await fetchGooglePicture(url, respond("<html>", "text/html"))).toBeNull();
    expect(
      await fetchGooglePicture(url, respond(new Uint8Array(MAX_PHOTO_BYTES + 1), "image/jpeg")),
    ).toBeNull();
    const failing = vi.fn(async () => {
      throw new Error("offline");
    });
    expect(await fetchGooglePicture(url, failing)).toBeNull();
  });
});
