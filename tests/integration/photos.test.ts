import { randomUUID } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import {
  houseCoverPath,
  MAX_PHOTO_BYTES,
  memberPhotoPath,
  PHOTOS_BUCKET,
} from "@/lib/photos/paths";
import { readPhoto, uploadPhoto } from "@/lib/photos/storage";

import { Fixtures, requireSupabaseApi, signIn, type TestMember } from "./fixtures";

// Spec 002, T006 (AC-4.4, AC-6.2; research R9): the `photos` bucket and its
// rules (migration 0010), through Supabase Storage with each member's own
// session, the way the app uploads and reads.

const fixtures = new Fixtures();
let adminA: TestMember;
let adultA: TestMember;
let memberB: TestMember;
let kidA: string;
let as: { adminA: SupabaseClient; adultA: SupabaseClient; memberB: SupabaseClient };

const webp = (bytes = 1000) => new Blob([new Uint8Array(bytes)], { type: "image/webp" });

async function clientFor(member: TestMember): Promise<SupabaseClient> {
  const token = await signIn(member);
  return createClient(inject("supabaseUrl"), inject("anonKey"), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

beforeAll(async () => {
  requireSupabaseApi();
  adultA = await fixtures.houseWithMember("Photos A");
  adminA = await fixtures.memberWithLogin(adultA.houseId, "admin", "Photos A admin");
  memberB = await fixtures.houseWithMember("Photos B");
  kidA = randomUUID();
  await sql`
    insert into identity.members (id, house_id, display_name, color, role)
    values (${kidA}, ${adultA.houseId}, 'Photos kid', 3, 'kid')`.execute(fixtures.db);
  as = {
    adminA: await clientFor(adminA),
    adultA: await clientFor(adultA),
    memberB: await clientFor(memberB),
  };
});

afterAll(async () => {
  // Test photos are removed through the Storage API with full access (the
  // bucket allows members no deletes, and Storage forbids deleting its rows
  // directly).
  const admin = createClient(inject("supabaseUrl"), inject("serviceRoleKey"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const stored = await sql<{ name: string }>`
    select name from storage.objects
    where bucket_id = 'photos' and (name like ${`${adultA.houseId}/%`} or name like ${`${memberB.houseId}/%`})`.execute(
    fixtures.db,
  );
  if (stored.rows.length > 0) {
    await admin.storage.from(PHOTOS_BUCKET).remove(stored.rows.map((row) => row.name));
  }
  await fixtures.cleanUp();
});

describe("the photos bucket", () => {
  it("002 AC-4.4 a member stores and reads their own photo and the house's cover", async () => {
    const own = memberPhotoPath(adultA.houseId, adultA.memberId, "image/webp", randomUUID());
    await uploadPhoto(own, webp(), as.adultA);
    expect((await readPhoto(own, as.adultA))?.size).toBe(1000);
    const cover = houseCoverPath(adultA.houseId, "image/webp", randomUUID());
    await uploadPhoto(cover, webp(), as.adultA);
    expect(await readPhoto(cover, as.adminA)).not.toBeNull();
  });

  it("002 AC-4.4 the bucket refuses files over 300 KB and other types", async () => {
    const big = memberPhotoPath(adultA.houseId, adultA.memberId, "image/webp", randomUUID());
    const tooBig = await as.adultA.storage
      .from(PHOTOS_BUCKET)
      .upload(big, webp(MAX_PHOTO_BYTES + 1), {
        contentType: "image/webp",
      });
    expect(tooBig.error).not.toBeNull();
    const png = `${adultA.houseId}/members/${adultA.memberId}/${randomUUID()}.webp`;
    const wrongType = await as.adultA.storage
      .from(PHOTOS_BUCKET)
      .upload(png, new Blob(["x"], { type: "image/png" }), { contentType: "image/png" });
    expect(wrongType.error).not.toBeNull();
  });

  it("002 AC-4.4 only an admin stores a kid's photo, and nobody another adult's", async () => {
    const kidPhoto = () => memberPhotoPath(adultA.houseId, kidA, "image/webp", randomUUID());
    await expect(uploadPhoto(kidPhoto(), webp(), as.adultA)).rejects.toThrow();
    await uploadPhoto(kidPhoto(), webp(), as.adminA);
    const adultsPhoto = memberPhotoPath(
      adultA.houseId,
      adultA.memberId,
      "image/webp",
      randomUUID(),
    );
    await expect(uploadPhoto(adultsPhoto, webp(), as.adminA)).rejects.toThrow();
  });

  it("002 AC-6.2 a member of House B can't read or upload House A's photos", async () => {
    const path = houseCoverPath(adultA.houseId, "image/webp", randomUUID());
    await uploadPhoto(path, webp(), as.adultA);
    expect(await readPhoto(path, as.memberB)).toBeNull();
    const intruder = houseCoverPath(adultA.houseId, "image/webp", randomUUID());
    await expect(uploadPhoto(intruder, webp(), as.memberB)).rejects.toThrow();
    const listed = await as.memberB.storage.from(PHOTOS_BUCKET).list(adultA.houseId);
    expect(listed.data ?? []).toEqual([]);
  });

  it("a stored photo is never replaced or deleted through the app", async () => {
    const path = houseCoverPath(adultA.houseId, "image/webp", randomUUID());
    await uploadPhoto(path, webp(), as.adultA);
    const replaced = await as.adultA.storage
      .from(PHOTOS_BUCKET)
      .upload(path, webp(2000), { contentType: "image/webp", upsert: true });
    expect(replaced.error).not.toBeNull();
    await as.adultA.storage.from(PHOTOS_BUCKET).remove([path]);
    expect((await readPhoto(path, as.adultA))?.size).toBe(1000);
  });
});
