import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { createSupabaseServerClient } from "@/lib/supabase/server";

import { DOCUMENTS_BUCKET, documentFileTypeOf, isDocumentFilePath } from "./paths";

/**
 * Storing and reading documents' files (spec 010, research R7).
 *
 * Always with the signed-in person's own session, so the bucket's rules
 * (migration 0035) decide: an active member adds a file to a live document
 * of their house that isn't an ID document, and reads a file only while it
 * is a live document's current file. Files are only ever added: a new file
 * is a new path. What a file may be (its size, type and first bytes) is
 * checked before this, by the module's `documentFileSchema`; the bucket
 * refuses anything over 3 MB or of another type again.
 */

type Storage = Pick<SupabaseClient, "storage">;

/** Stores a file at a new path. Throws if the bucket's rules or limits refuse it. */
export async function uploadDocumentFile(
  path: string,
  file: Blob,
  client?: Storage,
): Promise<void> {
  if (!isDocumentFilePath(path)) throw new Error("Not a document file path.");
  const supabase = client ?? (await createSupabaseServerClient());
  const { error } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .upload(path, file, { contentType: documentFileTypeOf(path), upsert: false });
  if (error) throw new Error("The file couldn't be stored.");
}

/** A stored file, or null when it doesn't exist or the person may not read it. */
export async function readDocumentFile(path: string, client?: Storage): Promise<Blob | null> {
  if (!isDocumentFilePath(path)) return null;
  const supabase = client ?? (await createSupabaseServerClient());
  const { data, error } = await supabase.storage.from(DOCUMENTS_BUCKET).download(path);
  return error || !data ? null : data;
}
