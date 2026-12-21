// The documents module: the house's documents that expire, their renewals
// and their files (spec 010, contracts/documents-module.md). Other code
// imports only from here ("@/modules/documents").
export { createDocument } from "./commands/create";
export {
  createDueRenewals,
  recordRenewal,
  recreateRenewal,
  RENEWALS_FROM,
} from "./commands/renewals";
export { sendDueSnoozes, snoozeRenewal, snoozesOffered } from "./commands/snooze";
export { deleteDocument, restoreDocument } from "./commands/delete";
export { eraseMember } from "./commands/erase";
export {
  attachFile,
  checkFile,
  newFilePath,
  removeFile,
  type AttachedFile,
} from "./commands/files";
export { updateDocument } from "./commands/update";
export { listCarLabels } from "./queries/cars";
export { listDeletedDocuments, type DeletedDocument } from "./queries/deleted";
export { fileNameOf } from "./queries/fileName";
export { listForBill, type BillDocument } from "./queries/forBill";
export { getRenewalForTask, type RenewalForTask } from "./queries/forTask";
export { getDocument, type DocumentDetail } from "./queries/get";
export { listDocuments, type DocumentOwner, type DocumentSummary } from "./queries/list";
export { listUpcomingRenewals } from "./queries/upcoming";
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
