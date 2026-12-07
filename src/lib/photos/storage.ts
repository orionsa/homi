import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { createSupabaseServerClient } from "@/lib/supabase/server";

import { isPhotoPath, isPhotoType, MAX_PHOTO_BYTES, PHOTOS_BUCKET, photoTypeOf } from "./paths";

/**
 * Storing and reading photos (spec 002, T006; research R9).
 *
 * Always with the signed-in person's own session, so the bucket's rules
 * (migration 0010) decide: members of a house read its photos; a member
 * uploads their own photo, an admin a kid's, anyone in the house the cover.
 * Photos are only ever added: a new photo is a new file.
 */

type Storage = Pick<SupabaseClient, "storage">;

/** A picture a form sent: WebP or JPEG, not empty, at most 300 KB (FR-018). */
export const photoFileSchema = z
  .instanceof(Blob)
  .refine((file) => file.size > 0, "empty")
  .refine((file) => file.size <= MAX_PHOTO_BYTES, "too-big")
  .refine((file) => isPhotoType(file.type), "wrong-type");

/** Stores a photo at a new path. Throws if the bucket's rules or limits refuse it. */
export async function uploadPhoto(path: string, file: Blob, client?: Storage): Promise<void> {
  if (!isPhotoPath(path)) throw new Error("Not a photo path.");
  const photo = photoFileSchema.parse(file);
  const supabase = client ?? (await createSupabaseServerClient());
  const { error } = await supabase.storage
    .from(PHOTOS_BUCKET)
    .upload(path, photo, { contentType: photoTypeOf(path), upsert: false });
  if (error) throw new Error("The photo couldn't be stored.");
}

/** A stored photo, or null when it doesn't exist or the person may not see it. */
export async function readPhoto(path: string, client?: Storage): Promise<Blob | null> {
  if (!isPhotoPath(path)) return null;
  const supabase = client ?? (await createSupabaseServerClient());
  const { data, error } = await supabase.storage.from(PHOTOS_BUCKET).download(path);
  return error || !data ? null : data;
}

// ---- The person's Google picture (the "you" step offers it) -------------------------

/**
 * The address of the person's Google picture at 512 px, from their sign-in
 * details, or null. Only Google's own picture host is accepted, so the server
 * never fetches an address someone else chose.
 */
export function googlePictureUrl(userMetadata: unknown): string | null {
  if (typeof userMetadata !== "object" || userMetadata === null) return null;
  const metadata = userMetadata as Record<string, unknown>;
  const raw = metadata.avatar_url ?? metadata.picture;
  if (typeof raw !== "string") return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !url.hostname.endsWith(".googleusercontent.com")) return null;
  // Google picture addresses end with a size such as "=s96-c"; ask for 512 px.
  url.pathname = /=s\d+(-c)?$/.test(url.pathname)
    ? url.pathname.replace(/=s\d+(-c)?$/, "=s512-c")
    : `${url.pathname}=s512-c`;
  url.search = "";
  url.hash = "";
  return url.toString();
}

/** Fetches the Google picture: JPEG or WebP, at most 300 KB, within 5 seconds; otherwise null. */
export async function fetchGooglePicture(
  url: string,
  fetcher: typeof fetch = fetch,
): Promise<Blob | null> {
  try {
    const response = await fetcher(url, { redirect: "error", signal: AbortSignal.timeout(5000) });
    if (!response.ok) return null;
    const type = response.headers.get("content-type")?.split(";")[0]?.trim();
    if (!isPhotoType(type)) return null;
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_PHOTO_BYTES) return null;
    return new Blob([bytes], { type });
  } catch {
    return null;
  }
}

/**
 * The signed-in person's own Google picture, fetched from Google, or null
 * (no Google account picture, or it can't be fetched). Used when the "you"
 * step keeps the picture it offered.
 */
export async function fetchOwnGooglePicture(): Promise<Blob | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const url = googlePictureUrl(data.user.user_metadata);
  return url ? fetchGooglePicture(url) : null;
}
