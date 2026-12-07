import { describe, expect, it } from "vitest";
import { z } from "zod";

import { IdentityError } from "@/modules/identity";

import { formErrorOf } from "./form-errors";

describe("formErrorOf", () => {
  it("shows refusals and bad input; throws real faults on", () => {
    expect(formErrorOf(new IdentityError("last-admin"))).toBe("last-admin");
    expect(formErrorOf(z.string().safeParse(1).error)).toBe("invalid");
    const fault = new Error("database down");
    expect(() => formErrorOf(fault)).toThrow(fault);
  });
});
