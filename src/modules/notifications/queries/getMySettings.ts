import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import { idSchema } from "../schemas";

export type MySettings = {
  /** How many of the person's devices get notifications (AC-1.6). */
  deviceCount: number;
  /** Whether the device named by the `homi_device` cookie is on and the person's. */
  thisDeviceOn: boolean;
};

/**
 * The caller's notification settings (spec 008, AC-1.6;
 * contracts/notifications-module.md): how many devices are on, and whether
 * this one is. `thisDeviceId` is the `homi_device` cookie, or null.
 */
export async function getMySettings(
  tx: Transaction,
  thisDeviceId: string | null,
): Promise<MySettings> {
  const current = await requireMember(tx);
  const devices = await tx
    .selectFrom("notifications.push_subscriptions")
    .select("id")
    .where("member_id", "=", current.member.id)
    .where("deleted_at", "is", null)
    .execute();
  const id = z.union([idSchema, z.null()]).safeParse(thisDeviceId);
  return {
    deviceCount: devices.length,
    thisDeviceOn: id.success && devices.some((device) => device.id === id.data),
  };
}
