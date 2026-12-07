import type { Transaction } from "@/lib/db/transaction";

import { IdentityError, refusalsAsIdentityErrors } from "../errors";
import { getCurrentMember } from "../queries/getCurrentMember";
import { addKidSchema } from "../schemas";

/**
 * Adds a kid to the admin's house: a member with the role kid and no login
 * (spec 002, AC-3.4). Admins only (the database's rule). Returns the new
 * member's id, for their photo.
 */
export async function addKid(tx: Transaction, input: unknown): Promise<{ memberId: string }> {
  const kid = addKidSchema.parse(input);
  const current = await getCurrentMember(tx);
  if (!current) throw new IdentityError("not-allowed");
  const row = await refusalsAsIdentityErrors(() =>
    tx
      .insertInto("identity.members")
      .values({
        house_id: current.house.id,
        display_name: kid.displayName,
        color: kid.color,
        role: "kid",
        birth_date: kid.birthDate,
      })
      .returning("id")
      .executeTakeFirstOrThrow(),
  );
  return { memberId: row.id };
}
