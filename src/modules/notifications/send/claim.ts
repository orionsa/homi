import { sql } from "kysely";

import type { Transaction } from "@/lib/db/transaction";

import type { NotificationType } from "../rules/catalog";

/** How many rows one run takes, and for how long no other run may take them. */
export const CLAIM_LIMIT = 100;
export const CLAIM_MINUTES = 2;

export type ClaimedRow = {
  id: string;
  house_id: string;
  member_id: string;
  type: NotificationType;
  actor_member_id: string | null;
  params: unknown;
  link: string;
  actions: string[];
};

/**
 * Takes the rows whose phone notification is due (research R4): due
 * (`deliver_after` has passed), not sent, not withdrawn, not deleted, and not
 * taken by another run in the last two minutes. `for update skip locked`
 * means two runs at the same moment never take the same row. The caller
 * commits before sending anything.
 */
export async function claimDue(
  tx: Transaction,
  only: { memberId: string | null; houseId: string | null },
): Promise<ClaimedRow[]> {
  const { rows } = await sql<ClaimedRow>`
    update notifications.queue q
    set claimed_until = now() + make_interval(mins => ${CLAIM_MINUTES})
    where q.id in (
      select id from notifications.queue
      where deliver_after <= now()
        and sent_at is null
        and withdrawn_at is null
        and deleted_at is null
        and (claimed_until is null or claimed_until < now())
        and (${only.memberId}::uuid is null or member_id = ${only.memberId}::uuid)
        and (${only.houseId}::uuid is null or house_id = ${only.houseId}::uuid)
      order by deliver_after, id
      limit ${CLAIM_LIMIT}
      for update skip locked
    )
    returning q.id, q.house_id, q.member_id, q.type, q.actor_member_id, q.params, q.link, q.actions
  `.execute(tx);
  return rows;
}

export type DeviceRow = {
  id: string;
  house_id: string;
  member_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

/** The members' devices that are still on. */
export async function liveDevices(tx: Transaction, memberIds: string[]): Promise<DeviceRow[]> {
  if (memberIds.length === 0) return [];
  return tx
    .selectFrom("notifications.push_subscriptions")
    .select(["id", "house_id", "member_id", "endpoint", "p256dh", "auth"])
    .where("member_id", "in", memberIds)
    .where("deleted_at", "is", null)
    .orderBy("created_at")
    .execute();
}

export type DeliveryRow = {
  queue_id: string;
  subscription_id: string;
  sent_at: Date | null;
  attempts: number;
  next_attempt_at: Date | null;
};

/** What each device already got for these rows. */
export async function deliveriesOf(tx: Transaction, queueIds: string[]): Promise<DeliveryRow[]> {
  if (queueIds.length === 0) return [];
  return tx
    .selectFrom("notifications.deliveries")
    .select(["queue_id", "subscription_id", "sent_at", "attempts", "next_attempt_at"])
    .where("queue_id", "in", queueIds)
    .where("deleted_at", "is", null)
    .execute();
}
