import { describe, expect, it } from "vitest";

import {
  documentFilePath,
  documentFileTypeOf,
  documentFileUrl,
  fileOwner,
  isDocumentFilePath,
} from "./paths";

const HOUSE = "11111111-0000-4000-8000-000000000001";
const DOCUMENT = "d1000000-0000-4000-8000-000000000001";
const FILE = "f1000000-0000-4000-8000-000000000001";

describe("document file paths (spec 010, research R7)", () => {
  it("makes a new path under the house and the document", () => {
    const path = documentFilePath(HOUSE, DOCUMENT, "application/pdf", FILE);
    expect(path).toBe(`${HOUSE}/documents/${DOCUMENT}/${FILE}.pdf`);
    expect(isDocumentFilePath(path)).toBe(true);
    expect(fileOwner(path)).toEqual({ houseId: HOUSE, documentId: DOCUMENT });
    expect(documentFileUrl(path)).toBe(`/document-files/${path}`);
    expect(documentFileTypeOf(path)).toBe("application/pdf");
    expect(documentFileTypeOf(documentFilePath(HOUSE, DOCUMENT, "image/webp", FILE))).toBe(
      "image/webp",
    );
    expect(documentFileTypeOf(documentFilePath(HOUSE, DOCUMENT, "image/jpeg", FILE))).toBe(
      "image/jpeg",
    );
  });

  it("accepts nothing but that shape", () => {
    for (const path of [
      `${HOUSE}/documents/${DOCUMENT}/policy.pdf`,
      `${HOUSE}/documents/${DOCUMENT}/${FILE}.docx`,
      `${HOUSE}/documents/${DOCUMENT}/../${FILE}.pdf`,
      `${HOUSE}/tasks/${DOCUMENT}/${FILE}.jpg`,
      `${HOUSE}/documents/${FILE}.pdf`,
      `/${HOUSE}/documents/${DOCUMENT}/${FILE}.pdf`,
    ]) {
      expect(isDocumentFilePath(path), path).toBe(false);
      expect(fileOwner(path), path).toBeNull();
      expect(documentFileUrl(path), path).toBeUndefined();
    }
    expect(documentFileUrl(null)).toBeUndefined();
  });
});
