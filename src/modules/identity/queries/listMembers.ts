import { notDeleted } from "@/lib/db/soft-delete";
import type { Transaction } from "@/lib/db/transaction";

import type { Role } from "../schemas";
import { getCurrentMember } from "./getCurrentMember";

export type HouseMember = {
  id: string;
  displayName: string;
  photoPath: string | null;
  color: number;
  role: Role;
  /** Kids only, as YYYY-MM-DD; null for everyone else or when not given. */
  birthDate: string | null;
  /** True for a member who signs in (adults and admins). */
  hasLogin: boolean;
};

const ROLE_ORDER: Record<Role, number> = { admin: 0, adult: 1, kid: 2 };

/**
 * The active members of the caller's house (spec 002, AC-3.3): admins, then
 * adults, then kids, each in the order they joined. Removed members aren't
 * listed (AC-3.7). Any member may see this; empty for someone with no house.
 */
export async function listMembers(tx: Transaction): Promise<HouseMember[]> {
  const current = await getCurrentMember(tx);
  if (!current) return [];
  const rows = await tx
    .selectFrom("identity.members")
    .select([
      "id",
      "display_name as displayName",
      "photo_path as photoPath",
      "color",
      "role",
      "birth_date as birthDate",
      "user_id as userId",
    ])
    .where("house_id", "=", current.house.id)
    .where("removed_at", "is", null)
    .where(notDeleted())
    .orderBy("created_at")
    .orderBy("id")
    .execute();
  return rows
    .map((row) => ({
      id: row.id,
      displayName: row.displayName,
      photoPath: row.photoPath,
      color: row.color,
      role: row.role as Role,
      birthDate: row.birthDate === null ? null : dateOnly(row.birthDate),
      hasLogin: row.userId !== null,
    }))
    .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]);
}

/** A date column as YYYY-MM-DD, whether the driver gives a string or a Date. */
function dateOnly(value: unknown): string {
  if (value instanceof Date) {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  return String(value).slice(0, 10);
}
