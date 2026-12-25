import type { Transaction } from "@/lib/db/transaction";

import { IdentityError, refusalsAsIdentityErrors } from "../errors";
import { getCurrentMember } from "../queries/getCurrentMember";
import { updateHouseSchema } from "../schemas";

/**
 * Changes the house's name, emoji, accent palette or look (spec 002, FR-017,
 * AC-4.1; spec 012, AC-2.2). Admins and adults may (kids never sign in); the cover photo has its
 * own command, setHouseCover, because it's uploaded first. Every member sees
 * the change on their next screen.
 */
export async function updateHouse(tx: Transaction, input: unknown): Promise<void> {
  const changes = updateHouseSchema.parse(input);
  const current = await getCurrentMember(tx);
  if (!current || current.member.role === "kid") throw new IdentityError("not-allowed");
  await refusalsAsIdentityErrors(() =>
    tx
      .updateTable("identity.houses")
      .set({
        ...(changes.name !== undefined ? { name: changes.name } : {}),
        ...(changes.emoji !== undefined ? { emoji: changes.emoji } : {}),
        ...(changes.accentPalette !== undefined ? { accent_palette: changes.accentPalette } : {}),
        ...(changes.look !== undefined ? { look: changes.look } : {}),
      })
      .where("id", "=", current.house.id)
      .executeTakeFirstOrThrow(),
  );
}
