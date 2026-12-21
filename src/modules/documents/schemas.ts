import { z } from "zod";

import { DOCUMENT_FILE_MAX_BYTES } from "@/lib/document-files/paths";
import { isDay } from "@/lib/months";
import type { RenewalKind } from "@/modules/tasks";

/**
 * The documents module's input checks (spec 010, data-model.md). Every value
 * from a request is checked with these before use; the database checks the
 * same limits again (migration 0035: `documents.is_line`, `documents.is_text`).
 *
 * Zod counts lengths in UTF-16 units and the database in characters, so an
 * emoji counts as 2 here and 1 there: the app is slightly stricter, never
 * looser.
 */

export const idSchema = z.uuid();

/**
 * Everything either side counts as a space: JavaScript's `\s`, and the
 * database's extra U+0085 (next line) and U+001C–U+001F (separators), as in
 * tasks' and shopping's names.
 */
const SPACES = /[\s\u0085\u001c-\u001f]+/g;
const EDGE_SPACES = /^[\s\u0085\u001c-\u001f]+|[\s\u0085\u001c-\u001f]+$/g;

/** One line: "  Car   insurance " → "Car insurance" (`documents.is_line`). */
export function normalizeLine(text: string): string {
  return text.replace(SPACES, " ").trim();
}

/** Several lines, trimmed at both ends only (`documents.is_text`). */
export function trimText(text: string): string {
  return text.replace(EDGE_SPACES, "");
}

/** A required line of 1–max characters. */
const lineSchema = (maxLength: number) =>
  z.string().transform(normalizeLine).pipe(z.string().min(1).max(maxLength));

/** An optional line; empty means none (null). */
const optionalLineSchema = (maxLength: number) =>
  z
    .string()
    .transform(normalizeLine)
    .pipe(z.string().max(maxLength))
    .transform((text) => (text === "" ? null : text))
    .nullable()
    .optional()
    .transform((text) => text ?? null);

/** An optional text; empty means none (null). */
const optionalTextSchema = (maxLength: number) =>
  z
    .string()
    .transform(trimText)
    .pipe(z.string().max(maxLength))
    .transform((text) => (text === "" ? null : text))
    .nullable()
    .optional()
    .transform((text) => text ?? null);

/** An optional id; empty or missing means none (null). */
const optionalIdSchema = z
  .union([idSchema, z.literal("")])
  .nullable()
  .optional()
  .transform((id) => (id ? id : null));

/** A calendar day, "2027-03-31", in the house's calendar. */
export const daySchema = z.string().refine(isDay, { message: "Not a day (YYYY-MM-DD)" });

/** The types, in the order the form lists them (AC-1.2; data-model.md `documents.type`). */
export const DOCUMENT_TYPES = [
  "insurance",
  "warranty",
  "car_test",
  "licence",
  "passport",
  "id_card",
  "other",
] as const;
export const documentTypeSchema = z.enum(DOCUMENT_TYPES);
export type DocumentType = z.infer<typeof documentTypeSchema>;

/** ID documents: they keep only the expiry date, never a file (User Story 2). */
export const ID_DOCUMENT_TYPES = [
  "licence",
  "passport",
  "id_card",
] as const satisfies readonly DocumentType[];

export function isIdDocument(type: DocumentType): boolean {
  return (ID_DOCUMENT_TYPES as readonly DocumentType[]).includes(type);
}

/**
 * The words before a renewal task's title (data-model.md, "The kind comes
 * from the document's type"): a car test's are "Car test:", a warranty's
 * "Warranty ends:", every other type's "Renew:".
 */
export function renewalKindFor(type: DocumentType): RenewalKind {
  if (type === "car_test") return "car_test";
  if (type === "warranty") return "warranty";
  return "renew";
}

/** The renewal lead time: 1 to 180 days, 30 unless changed (AC-1.8). */
export const MIN_LEAD_DAYS = 1;
export const MAX_LEAD_DAYS = 180;
export const DEFAULT_LEAD_DAYS = 30;
export const leadDaysSchema = z.coerce.number().int().min(MIN_LEAD_DAYS).max(MAX_LEAD_DAYS);

/**
 * A document as the form sends it (contracts/documents-module.md,
 * `createDocument`): data-model.md `name` (1–80), `type`, `expires_on`, a
 * member or a car (1–40) but not both (AC-1.3), `notes` (up to 1,000),
 * `lead_days` (30 when not given) and the bill it's linked to.
 */
export const documentInputSchema = z
  .object({
    name: lineSchema(80),
    type: documentTypeSchema,
    expiresOn: daySchema,
    memberId: optionalIdSchema,
    carLabel: optionalLineSchema(40),
    notes: optionalTextSchema(1000),
    leadDays: z
      .union([leadDaysSchema, z.literal(""), z.null()])
      .optional()
      .transform((days) => (typeof days === "number" ? days : DEFAULT_LEAD_DAYS)),
    recurringExpenseId: optionalIdSchema,
  })
  .refine((document) => document.memberId === null || document.carLabel === null, {
    message: "A member or a car, not both",
    path: ["carLabel"],
  });

export type DocumentInput = z.infer<typeof documentInputSchema>;

/** A file's largest size: 3 MB (AC-1.5; data-model.md `documents.file_size`). */
export const MAX_FILE_BYTES = DOCUMENT_FILE_MAX_BYTES;

/** The kinds of file a document holds, and the extension each is stored with (research R7). */
export const FILE_TYPES = {
  "application/pdf": "pdf",
  "image/webp": "webp",
  "image/jpeg": "jpg",
} as const;
export type FileType = keyof typeof FILE_TYPES;

/** Whether a file's first bytes are what its type says (a PDF starts with "%PDF-"). */
export function startsAsItsType(type: FileType, head: Uint8Array): boolean {
  const at = (offset: number, text: string) =>
    [...text].every((char, index) => head[offset + index] === char.charCodeAt(0));
  if (type === "application/pdf") return at(0, "%PDF-");
  if (type === "image/webp") return at(0, "RIFF") && at(8, "WEBP");
  return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
}

/**
 * A file as it is uploaded (research R7): its original name (1–120
 * characters, for the download), its size (at most 3 MB), its type (PDF,
 * WebP or JPEG), and its first bytes, which must match the type.
 */
export const documentFileSchema = z
  .object({
    name: lineSchema(120),
    size: z.number().int().min(1).max(MAX_FILE_BYTES),
    type: z.enum(Object.keys(FILE_TYPES) as [FileType, ...FileType[]]),
    head: z.instanceof(Uint8Array),
  })
  .refine((file) => startsAsItsType(file.type, file.head), {
    message: "The file isn't what its type says",
    path: ["head"],
  });

export type DocumentFile = z.infer<typeof documentFileSchema>;

/** The list's filters (AC-3.3): by member, car and type, combined. */
export const documentFiltersSchema = z.object({
  memberId: idSchema.optional(),
  carLabel: lineSchema(40).optional(),
  type: documentTypeSchema.optional(),
});

export type DocumentFilters = z.infer<typeof documentFiltersSchema>;
