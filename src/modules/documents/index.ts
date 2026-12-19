// The documents module: the house's documents that expire, their renewals
// and their files (spec 010, contracts/documents-module.md). Other code
// imports only from here ("@/modules/documents").
export { createDocument } from "./commands/create";
export { deleteDocument, restoreDocument } from "./commands/delete";
export { updateDocument } from "./commands/update";
export {
  DOCUMENT_ERROR_CODES,
  DocumentError,
  fromDatabaseError,
  isDocumentError,
  refusalsAsDocumentErrors,
  type DocumentErrorCode,
} from "./errors";
export {
  daysToExpiry,
  groupOf,
  isInsideWindow,
  renewalState,
  SNOOZE_DAYS,
  snoozesThatFit,
  snoozeTime,
  windowStart,
  type DocumentGroup,
  type RenewalDocument,
  type RenewalState,
  type RenewalTask,
  type SnoozeDays,
} from "./rules/renewal-state";
export {
  DEFAULT_LEAD_DAYS,
  DOCUMENT_TYPES,
  documentFileSchema,
  documentFiltersSchema,
  documentInputSchema,
  documentTypeSchema,
  FILE_TYPES,
  ID_DOCUMENT_TYPES,
  isIdDocument,
  MAX_FILE_BYTES,
  MAX_LEAD_DAYS,
  MIN_LEAD_DAYS,
  renewalKindFor,
  startsAsItsType,
  type DocumentFile,
  type DocumentFilters,
  type DocumentInput,
  type DocumentType,
  type FileType,
} from "./schemas";
