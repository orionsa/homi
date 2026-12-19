/**
 * Why the documents module refused something (spec 010,
 * contracts/documents-module.md). Pages and actions translate the code
 * (messages/*.json "documents.errors"); the person never sees database
 * text. The codes are written with dashes, like the other modules'.
 */
export const DOCUMENT_ERROR_CODES = [
  /** No active member with a login: a newcomer or a removed member. */
  "not-allowed",
  /** The document, or the member it's for, isn't in the caller's house, or doesn't exist. */
  "not-found",
  /** The input doesn't meet the rules: a length, a date, both a member and a car. */
  "invalid",
  /** A file for a passport, an ID card or a driving licence (AC-2.2). */
  "id-document-file",
  /** A file over 3 MB (AC-1.5). */
  "file-too-big",
  /** A file that isn't a PDF, WebP or JPEG, or isn't what its type says (AC-1.5). */
  "file-type",
  /** The bill to link isn't one of the house's live bills (AC-1.7). */
  "bill-not-found",
  /** "Renewed until?" with a date on or before the current expiry date. */
  "date-not-later",
  /** A snooze that would come back on or after the expiry date (AC-9.5). */
  "snooze-too-late",
  /** Someone saved the document, or acted on its renewal, since the person saw it. */
  "changed",
] as const;

export type DocumentErrorCode = (typeof DOCUMENT_ERROR_CODES)[number];

export class DocumentError extends Error {
  constructor(readonly code: DocumentErrorCode) {
    super(`Documents: ${code}`);
    this.name = "DocumentError";
  }
}

export function isDocumentError(error: unknown): error is DocumentError {
  return error instanceof DocumentError;
}

/**
 * The checks on what a person typed (migration 0035). Only these are
 * "invalid"; every other check (a file's columns together, its path) guards
 * the module's own logic, and a refusal there is a bug that must fail loudly.
 */
const INPUT_CHECKS = [
  "documents_name_check",
  "documents_type_check",
  "documents_car_label_check",
  "documents_lead_days_check",
  "documents_notes_check",
  "documents_file_name_check",
  "one_owner_at_most",
];

/**
 * The documents error a database error stands for, or null for anything
 * else, which is then thrown as it is: a real fault, not a refusal.
 */
export function fromDatabaseError(error: unknown): DocumentError | null {
  if (typeof error !== "object" || error === null) return null;
  const { code, constraint_name: constraint } = error as {
    code?: unknown;
    constraint_name?: unknown;
  };
  // Row-level security or column permissions refused it.
  if (code === "42501") return new DocumentError("not-allowed");
  // A reference to a row that isn't in the caller's house, or no longer exists.
  if (code === "23503") return new DocumentError("not-found");
  if (code === "23514" && typeof constraint === "string") {
    if (INPUT_CHECKS.includes(constraint)) return new DocumentError("invalid");
    if (constraint === "no_file_on_id_documents") return new DocumentError("id-document-file");
    if (constraint === "documents_file_size_check") return new DocumentError("file-too-big");
  }
  return null;
}

/** Runs a database step, turning the database's refusals into documents errors. */
export async function refusalsAsDocumentErrors<T>(step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (error) {
    throw fromDatabaseError(error) ?? error;
  }
}
