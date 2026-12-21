/**
 * Document file paths (spec 010, research R7). Shared by the server
 * (uploading, serving) and the browser (the form's checks), so nothing here
 * may use Node-only or server-only code.
 *
 * Paths in the private `documents` bucket:
 *   <house id>/documents/<document id>/<random id>.<pdf|webp|jpg>
 * The database checks the same shape (`documents.file_owner`, migration 0035).
 */

export const DOCUMENTS_BUCKET = "documents";

/** The largest file a document holds: 3 MB, as the bucket's own limit (research R7). */
export const DOCUMENT_FILE_MAX_BYTES = 3 * 1024 * 1024;

/** The kinds of file a document holds, by type, with the extension each is stored with. */
export const DOCUMENT_FILE_TYPES = {
  "application/pdf": "pdf",
  "image/webp": "webp",
  "image/jpeg": "jpg",
} as const;
export type DocumentFileType = keyof typeof DOCUMENT_FILE_TYPES;

export function isDocumentFileType(value: unknown): value is DocumentFileType {
  return typeof value === "string" && Object.hasOwn(DOCUMENT_FILE_TYPES, value);
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const DOCUMENT_FILE_PATH = new RegExp(`^(${UUID})/documents/(${UUID})/${UUID}\\.(pdf|webp|jpg)$`);

/** Whether a path has the shape of a document's file (and nothing else, such as "../"). */
export function isDocumentFilePath(path: string): boolean {
  return DOCUMENT_FILE_PATH.test(path);
}

/** The house and document a file path belongs to, or null when it isn't one. */
export function fileOwner(path: string): { houseId: string; documentId: string } | null {
  const match = DOCUMENT_FILE_PATH.exec(path);
  return match ? { houseId: match[1]!, documentId: match[2]! } : null;
}

/** A new path for a document's file. `id` is a fresh random id (crypto.randomUUID()). */
export function documentFilePath(
  houseId: string,
  documentId: string,
  type: DocumentFileType,
  id: string,
): string {
  return `${houseId}/documents/${documentId}/${id}.${DOCUMENT_FILE_TYPES[type]}`;
}

/** Where the app serves a stored file (src/app/document-files/[...path]), or nothing. */
export function documentFileUrl(path: string | null | undefined): string | undefined {
  return path && isDocumentFilePath(path) ? `/document-files/${path}` : undefined;
}

/** The type a stored path holds, from its extension. */
export function documentFileTypeOf(path: string): DocumentFileType {
  if (path.endsWith(".pdf")) return "application/pdf";
  return path.endsWith(".webp") ? "image/webp" : "image/jpeg";
}

/** A file's size as people read it: "240 KB", "1.2 MB" (always in Latin units, in both languages). */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
