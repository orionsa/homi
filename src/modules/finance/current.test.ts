import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Transaction } from "@/lib/db/transaction";

const { getCurrentMember } = vi.hoisted(() => ({ getCurrentMember: vi.fn() }));
vi.mock("@/modules/identity", () => ({ getCurrentMember }));

import { requireAdult } from "./current";
import { FinanceError } from "./errors";

const tx = {} as Transaction;
const memberAs = (role: string) => ({ member: { id: "m", role }, house: { id: "h" } });

describe("requireAdult", () => {
  beforeEach(() => getCurrentMember.mockReset());

  it("gives an admin's or an adult's membership", async () => {
    for (const role of ["admin", "adult"]) {
      getCurrentMember.mockResolvedValue(memberAs(role));
      await expect(requireAdult(tx)).resolves.toEqual(memberAs(role));
    }
  });

  it("refuses a kid, and someone without a house", async () => {
    getCurrentMember.mockResolvedValue(memberAs("kid"));
    await expect(requireAdult(tx)).rejects.toEqual(new FinanceError("not-allowed"));
    getCurrentMember.mockResolvedValue(null);
    await expect(requireAdult(tx)).rejects.toEqual(new FinanceError("not-allowed"));
  });
});
