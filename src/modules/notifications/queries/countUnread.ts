import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { LIST_DAYS } from "./listMine";

/**
 * How many of the caller's notifications in the list are unread, up to 10
 * (the bell shows "9+"; spec 008, AC-2.2, research R14). One indexed count.
 */
export async function countUnread(tx: Transaction): Promise<number> {
  const current = await requireMember(tx);
  const { rows } = await sql<{ count: number }>`
    select count(*)::int as count from (
      select 1 from notifications.queue
      where member_id = ${current.member.id}
        and read_at is null
        and deleted_at is null
        and created_at > now() - make_interval(days => ${LIST_DAYS})
      limit 10
    ) unread`.execute(tx);
  return rows[0]?.count ?? 0;
}
