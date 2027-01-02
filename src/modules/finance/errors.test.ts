import { describe, expect, it } from "vitest";

import en from "../../../messages/en.json";
import he from "../../../messages/he.json";

import {
  FINANCE_ERROR_CODES,
  FinanceError,
  fromDatabaseError,
  refusalsAsFinanceErrors,
} from "./errors";

describe("finance errors", () => {
  it("every code has a message in both languages", () => {
    for (const code of FINANCE_ERROR_CODES) {
      expect(en.financeErrors[code], code).toBeTruthy();
      expect(he.financeErrors[code], code).toBeTruthy();
    }
    expect(Object.keys(en.financeErrors).sort()).toEqual([...FINANCE_ERROR_CODES].sort());
  });

  it("turns the database's refusals into codes", () => {
    expect(
      fromDatabaseError({ code: "42501", message: "new row violates row-level security" }),
    ).toEqual(new FinanceError("not-allowed"));
    expect(
      fromDatabaseError({ code: "23505", message: "duplicate", constraint_name: "tags_name_once" }),
    ).toEqual(new FinanceError("name-taken"));
    expect(fromDatabaseError({ code: "23514", message: "violates check constraint" })).toEqual(
      new FinanceError("invalid"),
    );
  });

  it("leaves real faults alone, including months that don't add up", () => {
    expect(fromDatabaseError({ code: "23505", constraint_name: "something_else" })).toBeNull();
    expect(
      fromDatabaseError({ code: "23514", message: "HOMI_EXPENSE_MONTHS: the months of expense …" }),
    ).toBeNull();
    expect(fromDatabaseError(new Error("connection lost"))).toBeNull();
    expect(fromDatabaseError("nope")).toBeNull();
  });

  it("refusalsAsFinanceErrors rethrows translated refusals and real faults", async () => {
    await expect(refusalsAsFinanceErrors(() => Promise.reject({ code: "42501" }))).rejects.toEqual(
      new FinanceError("not-allowed"),
    );
    const fault = new Error("boom");
    await expect(refusalsAsFinanceErrors(() => Promise.reject(fault))).rejects.toBe(fault);
    await expect(refusalsAsFinanceErrors(() => Promise.resolve(7))).resolves.toBe(7);
  });

  it("a refund that's too large says how much is left", () => {
    expect(new FinanceError("refund-too-large", 1250).remaining).toBe(1250);
  });

  it("015 AC-1.9 a deleted category says which one", () => {
    expect(new FinanceError("category-gone", undefined, ["some-id"]).categoryIds).toEqual([
      "some-id",
    ]);
  });
});
