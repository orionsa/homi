import { describe, expect, it } from "vitest";

import en from "../../../messages/en.json";
import he from "../../../messages/he.json";

import {
  agorotSchema,
  categoryNameSchema,
  daySchema,
  DEFAULT_CATEGORY_KEYS,
  descriptionSchema,
  monthSchema,
  normaliseName,
  paymentMethodSchema,
  removeBudgetSchema,
  setBudgetSchema,
  storeNameSchema,
  tagNameSchema,
  typedAmountSchema,
} from "./schemas";

describe("finance schemas", () => {
  it("003 AC-1.3 a typed amount becomes agorot, and a refused one says why", () => {
    expect(typedAmountSchema.parse("42.5")).toBe(4250);
    expect(typedAmountSchema.parse("1,250.50")).toBe(125050);
    const refused = typedAmountSchema.safeParse("1.234");
    expect(refused.success).toBe(false);
    expect(refused.error?.issues[0]?.message).toBe("too-many-decimals");
    expect(agorotSchema.safeParse(0).success).toBe(false);
    expect(agorotSchema.safeParse(999_999_999).success).toBe(true);
    expect(agorotSchema.safeParse(1_000_000_000).success).toBe(false);
    expect(agorotSchema.safeParse(12.5).success).toBe(false);
  });

  it("names are trimmed with inner spaces collapsed, within their lengths", () => {
    expect(normaliseName("  Big   dogs ")).toBe("Big dogs");
    expect(categoryNameSchema.parse(" Pets ")).toBe("Pets");
    expect(categoryNameSchema.safeParse("x".repeat(31)).success).toBe(false);
    expect(categoryNameSchema.safeParse("   ").success).toBe(false);
    expect(storeNameSchema.safeParse("x".repeat(40)).success).toBe(true);
    expect(storeNameSchema.safeParse("x".repeat(41)).success).toBe(false);
    expect(tagNameSchema.parse("Greece  2026")).toBe("Greece 2026");
  });

  it("months, days, methods and descriptions", () => {
    expect(monthSchema.safeParse("2027-03").success).toBe(true);
    expect(monthSchema.safeParse("2027-03-01").success).toBe(false);
    expect(daySchema.safeParse("2028-02-29").success).toBe(true);
    expect(daySchema.safeParse("2027-02-29").success).toBe(false);
    expect(paymentMethodSchema.safeParse("cash").success).toBe(true);
    expect(paymentMethodSchema.safeParse("bitcoin").success).toBe(false);
    expect(descriptionSchema.parse("  ")).toBeNull();
    expect(descriptionSchema.safeParse("x".repeat(201)).success).toBe(false);
  });

  it("003 AC-7.1 every default category has a name in Hebrew and English", () => {
    for (const key of DEFAULT_CATEGORY_KEYS) {
      expect(en.financeCategories[key], key).toBeTruthy();
      expect(he.financeCategories[key], key).toBeTruthy();
    }
    expect(Object.keys(en.financeCategories)).toEqual([...DEFAULT_CATEGORY_KEYS]);
  });

  it("009 a budget is a category and an amount of ₪0.01 up, typed or in agorot", () => {
    const categoryId = "0e1a2b3c-0000-4000-8000-000000000001";
    expect(setBudgetSchema.parse({ categoryId, amount: "500.50" })).toEqual({
      categoryId,
      amount: 50050,
    });
    expect(setBudgetSchema.parse({ categoryId, amount: 80000 }).amount).toBe(80000);
    const zero = setBudgetSchema.safeParse({ categoryId, amount: "0" });
    expect(zero.success).toBe(false);
    expect(setBudgetSchema.safeParse({ categoryId, amount: 0 }).success).toBe(false);
    expect(setBudgetSchema.safeParse({ categoryId: "nope", amount: 100 }).success).toBe(false);
    expect(removeBudgetSchema.parse({ categoryId })).toEqual({ categoryId });
  });
});
