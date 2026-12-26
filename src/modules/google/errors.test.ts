import { describe, expect, it } from "vitest";

import { fromDatabaseError, GoogleError, isGoogleError, refusalsAsGoogleErrors } from "./errors";

describe("google errors", () => {
  it("turns the database's refusals into codes, without its text", () => {
    expect(fromDatabaseError({ code: "42501", message: "row-level security" })).toEqual(
      new GoogleError("not_allowed"),
    );
    expect(
      fromDatabaseError({ code: "23505", constraint_name: "export_runs_one_running" }),
    ).toEqual(new GoogleError("already_running"));
    for (const table of ["drive_connections", "calendar_connections"]) {
      expect(
        fromDatabaseError({ code: "23514", constraint_name: `${table}_google_email_check` }),
      ).toEqual(new GoogleError("invalid"));
    }
    expect(new GoogleError("not_allowed").message).not.toMatch(/row-level|security/);
  });

  it("leaves a broken rule of the module's own as a real fault", () => {
    expect(fromDatabaseError({ code: "23505", constraint_name: "spreadsheets_one_kept" })).toBe(
      null,
    );
    expect(fromDatabaseError({ code: "23514", constraint_name: "cleared_when_empty" })).toBe(null);
    expect(fromDatabaseError(new Error("boom"))).toBe(null);
    expect(fromDatabaseError("text")).toBe(null);
  });

  it("refusalsAsGoogleErrors rethrows refusals as codes and faults as they are", async () => {
    const refused = await refusalsAsGoogleErrors(() => Promise.reject({ code: "42501" })).catch(
      (error: unknown) => error,
    );
    expect(isGoogleError(refused)).toBe(true);
    const fault = new Error("connection lost");
    await expect(refusalsAsGoogleErrors(() => Promise.reject(fault))).rejects.toBe(fault);
    await expect(refusalsAsGoogleErrors(() => Promise.resolve(3))).resolves.toBe(3);
  });
});
