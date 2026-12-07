import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "./route";

// Spec 002, T006: the person's own Google picture, for the "you" step.

const released = vi.hoisted(() => ({ value: true }));
const user = vi.hoisted(() => ({ value: null as { user_metadata: unknown } | null }));
const fetched = vi.hoisted(() => ({ urls: [] as string[] }));

vi.mock("@/lib/release", () => ({ isReleased: async () => released.value }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: user.value }, error: null }) },
  }),
}));
vi.mock("@/lib/photos/storage", async (original) => ({
  ...(await original<typeof import("@/lib/photos/storage")>()),
  fetchGooglePicture: async (url: string) => {
    fetched.urls.push(url);
    return new Blob(["jpg"], { type: "image/jpeg" });
  },
}));
vi.mock("server-only", () => ({}));

beforeEach(() => {
  released.value = true;
  user.value = { user_metadata: { avatar_url: "https://lh3.googleusercontent.com/a/x=s96-c" } };
  fetched.urls = [];
});

describe("GET /photos/google", () => {
  it("serves the signed-in person's Google picture at 512 px", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/jpeg");
    expect(fetched.urls).toEqual(["https://lh3.googleusercontent.com/a/x=s512-c"]);
  });

  it("never fetches an address outside Google's picture host", async () => {
    user.value = { user_metadata: { avatar_url: "https://example.com/me.jpg" } };
    expect((await GET()).status).toBe(404);
    expect(fetched.urls).toEqual([]);
  });

  it("answers not found when signed out, without a picture, or with the switch off", async () => {
    user.value = { user_metadata: {} };
    expect((await GET()).status).toBe(404);
    user.value = null;
    expect((await GET()).status).toBe(404);
    released.value = false;
    expect((await GET()).status).toBe(404);
  });
});
