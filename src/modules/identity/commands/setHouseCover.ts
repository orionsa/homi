import type { Transaction } from "@/lib/db/transaction";
import { isPhotoPath } from "@/lib/photos/paths";

import { IdentityError, refusalsAsIdentityErrors } from "../errors";
import { getCurrentMember } from "../queries/getCurrentMember";

/**
 * Sets the house's cover photo to a file already stored in the photos
 * bucket, or removes it with null (spec 002, FR-017, AC-1.3, AC-4.1). Any
 * member of the house may (the house's own rules).
 */
export async function setHouseCover(tx: Transaction, path: string | null): Promise<void> {
  const current = await getCurrentMember(tx);
  if (!current) throw new IdentityError("not-allowed");
  if (path !== null && !(isPhotoPath(path) && path.startsWith(`${current.house.id}/house/`))) {
    throw new IdentityError("invalid");
  }
  await refusalsAsIdentityErrors(() =>
    tx
      .updateTable("identity.houses")
      .set({ cover_photo_path: path })
      .where("id", "=", current.house.id)
      .execute(),
  );
}
