import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { idSchema } from "../schemas";

/**
 * Whether nobody did anything with a task since it was saved (spec 016,
 * AC-4.2; research R11): it wasn't changed, answered, done or deleted, and has
 * no comment or photo. A reminder Homi sent meanwhile doesn't count, so this
 * reads who changed it in the audit log. `since` is the database's own text of
 * the moment: its times are finer than JavaScript's, so they're compared there.
 */
export async function isTaskUntouched(
  tx: Transaction,
  id: string,
  since: string,
): Promise<boolean> {
  const { house } = await requireMember(tx);
  const taskId = idSchema.parse(id);
  const { rows } = await sql<{ untouched: boolean }>`
    select exists (
      select 1 from tasks.tasks t
      where t.id = ${taskId} and t.house_id = ${house.id} and t.deleted_at is null
        and not exists (
          select 1 from platform.audit_log a
          where a.table_name = 'tasks.tasks' and a.row_id = t.id
            and a.actor_member_id is not null and a.at > ${since}::timestamptz)
        and not exists (
          select 1 from tasks.task_for_whom w
          where w.task_id = t.id and w.updated_at > ${since}::timestamptz)
        and not exists (
          select 1 from tasks.comments c where c.task_id = t.id and c.deleted_at is null)
        and not exists (
          select 1 from tasks.task_photos p where p.task_id = t.id and p.deleted_at is null)
    ) as untouched`.execute(tx);
  return rows[0]!.untouched;
}
