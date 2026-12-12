import { describe, expect, it } from "vitest";

import en from "../../../messages/en.json";
import he from "../../../messages/he.json";

import {
  fromDatabaseError,
  refusalsAsShoppingErrors,
  SHOPPING_ERROR_CODES,
  ShoppingError,
} from "./errors";

describe("shopping errors", () => {
  it("every code has a message in both languages", () => {
    for (const code of SHOPPING_ERROR_CODES) {
      expect(en.shoppingErrors[code], code).toBeTruthy();
      expect(he.shoppingErrors[code], code).toBeTruthy();
    }
    expect(Object.keys(en.shoppingErrors).sort()).toEqual([...SHOPPING_ERROR_CODES].sort());
    expect(Object.keys(he.shoppingErrors).sort()).toEqual([...SHOPPING_ERROR_CODES].sort());
  });

  it("turns the database's refusals into codes", () => {
    expect(fromDatabaseError({ code: "42501", message: "row-level security" })).toEqual(
      new ShoppingError("not-allowed"),
    );
    for (const index of ["lists_name_once", "regular_items_name_once", "trip_items_name_once"]) {
      expect(fromDatabaseError({ code: "23505", constraint_name: index }), index).toEqual(
        new ShoppingError("name-taken"),
      );
    }
    expect(
      fromDatabaseError({
        code: "23514",
        message: "HOMI_TRIP_FINISHED: trip … is already finished",
      }),
    ).toEqual(new ShoppingError("not-current"));
    expect(fromDatabaseError({ code: "23514", constraint_name: "main_is_never_deleted" })).toEqual(
      new ShoppingError("main-list"),
    );
    expect(fromDatabaseError({ code: "23514", constraint_name: "quantity_check" })).toEqual(
      new ShoppingError("invalid"),
    );
  });

  it("leaves real faults alone", () => {
    expect(fromDatabaseError({ code: "23505", constraint_name: "trips_one_current" })).toBeNull();
    expect(fromDatabaseError(new Error("connection lost"))).toBeNull();
    expect(fromDatabaseError("nope")).toBeNull();
  });

  it("refusalsAsShoppingErrors rethrows translated refusals and real faults", async () => {
    await expect(refusalsAsShoppingErrors(() => Promise.reject({ code: "42501" }))).rejects.toEqual(
      new ShoppingError("not-allowed"),
    );
    const fault = new Error("boom");
    await expect(refusalsAsShoppingErrors(() => Promise.reject(fault))).rejects.toBe(fault);
    await expect(refusalsAsShoppingErrors(() => Promise.resolve(7))).resolves.toBe(7);
  });
});
