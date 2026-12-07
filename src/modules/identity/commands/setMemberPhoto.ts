import { z } from "zod";

import { notDeleted } from "@/lib/db/soft-delete";
import type { Transaction } from "@/lib/db/transaction";
import { isPhotoPath } from "@/lib/photos/paths";

import { IdentityError, refusalsAsIdentityErrors } from "../errors";
import { getCurrentMember } from "../queries/getCurrentMember";

/**
 * Sets a member's photo to a file already stored in the photos bucket, or
 * removes it with null (spec 002, FR-016, FR-018, AC-4.2, AC-4.4). The path
 * must be under that member's own folder of the caller's house. Who may do
 * it is the database's rule: the member themselves, or an admin for a kid
 * (identity.check_member_change); anything else is "not-allowed".
 */
export async function setMemberPhoto(
  tx: Transaction,
  memberId: string,
  path: string | null,
): Promise<void> {
  const id = z.uuid().parse(memberId);
  const current = await getCurrentMember(tx);
  if (!current) throw new IdentityError("not-allowed");
  if (
    path !== null &&
    !(isPhotoPath(path) && path.startsWith(`${current.house.id}/members/${id}/`))
  ) {
    throw new IdentityError("invalid");
  }
  const result = await refusalsAsIdentityErrors(() =>
    tx
      .updateTable("identity.members")
      .set({ photo_path: path })
      .where("id", "=", id)
      .where("removed_at", "is", null)
      .where(notDeleted())
      .executeTakeFirst(),
  );
  if (result.numUpdatedRows === 0n) throw new IdentityError("not-allowed");
}
