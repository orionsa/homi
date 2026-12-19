import { describe, expect, it } from "vitest";

import en from "../../../messages/en.json";
import he from "../../../messages/he.json";

import {
  DOCUMENT_ERROR_CODES,
  DocumentError,
  fromDatabaseError,
  refusalsAsDocumentErrors,
} from "./errors";

describe("documents errors", () => {
  it("every code has a message in both languages", () => {
    for (const code of DOCUMENT_ERROR_CODES) {
      expect(en.documents.errors[code], code).toBeTruthy();
      expect(he.documents.errors[code], code).toBeTruthy();
    }
    expect(Object.keys(en.documents.errors).sort()).toEqual([...DOCUMENT_ERROR_CODES].sort());
    expect(Object.keys(he.documents.errors).sort()).toEqual([...DOCUMENT_ERROR_CODES].sort());
  });

  it("turns the database's refusals into codes, without its text", () => {
    expect(fromDatabaseError({ code: "42501", message: "row-level security" })).toEqual(
      new DocumentError("not-allowed"),
    );
    expect(fromDatabaseError({ code: "23503" })).toEqual(new DocumentError("not-found"));
    expect(fromDatabaseError({ code: "23514", constraint_name: "documents_name_check" })).toEqual(
      new DocumentError("invalid"),
    );
    expect(fromDatabaseError({ code: "23514", constraint_name: "one_owner_at_most" })).toEqual(
      new DocumentError("invalid"),
    );
    expect(
      fromDatabaseError({ code: "23514", constraint_name: "no_file_on_id_documents" }),
    ).toEqual(new DocumentError("id-document-file"));
    expect(
      fromDatabaseError({ code: "23514", constraint_name: "documents_file_size_check" }),
    ).toEqual(new DocumentError("file-too-big"));
    expect(new DocumentError("not-allowed").message).not.toMatch(/row-level|security/);
  });

  it("leaves a broken rule of the module's own as a real fault", () => {
    expect(fromDatabaseError({ code: "23514", constraint_name: "file_belongs_here" })).toBeNull();
    expect(fromDatabaseError({ code: "23514", constraint_name: "file_together" })).toBeNull();
    expect(fromDatabaseError(new Error("boom"))).toBeNull();
    expect(fromDatabaseError("text")).toBeNull();
  });

  it("refusalsAsDocumentErrors rethrows refusals as codes and faults as they are", async () => {
    await expect(refusalsAsDocumentErrors(() => Promise.reject({ code: "23503" }))).rejects.toEqual(
      new DocumentError("not-found"),
    );
    const fault = new Error("connection lost");
    await expect(refusalsAsDocumentErrors(() => Promise.reject(fault))).rejects.toBe(fault);
    await expect(refusalsAsDocumentErrors(() => Promise.resolve(3))).resolves.toBe(3);
  });
});
