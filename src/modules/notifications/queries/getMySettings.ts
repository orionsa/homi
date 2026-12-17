import { sql } from "kysely";
import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";

import { requireMember } from "../current";
import type { SettingType } from "../rules/catalog";
import { idSchema, type QuietPeriod } from "../schemas";

export type MySettings = {
  /** How many of the person's devices get notifications (AC-1.6). */
  deviceCount: number;
  /** Whether the device named by the `homi_device` cookie is on and the person's. */
  thisDeviceOn: boolean;
  /** The types the person turned off (AC-5.1); every other type is on. */
  typesOff: SettingType[];
  /** Their quiet periods, oldest first, on the house's clocks (AC-5.3, AC-5.7). */
  quietPeriods: (QuietPeriod & { id: string })[];
};

/**
 * The caller's notification settings (spec 008, AC-1.6, AC-5.1, AC-5.3;
 * contracts/notifications-module.md): how many devices are on, whether
 * this one is, the types turned off and the quiet periods. `thisDeviceId`
 * is the `homi_device` cookie, or null.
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
  const off = await tx
    .selectFrom("notifications.preferences")
    .select("type")
    .where("member_id", "=", current.member.id)
    .where("deleted_at", "is", null)
    .where("enabled", "=", false)
    .orderBy("type")
    .execute();
  const periods = await tx
    .selectFrom("notifications.quiet_hours")
    .select([
      "id",
      "start_day",
      "end_day",
      sql<string>`to_char(start_time, 'HH24:MI')`.as("start_time"),
      sql<string>`to_char(end_time, 'HH24:MI')`.as("end_time"),
    ])
    .where("member_id", "=", current.member.id)
    .where("deleted_at", "is", null)
    .orderBy("created_at")
    .orderBy("id")
    .execute();
  const id = z.union([idSchema, z.null()]).safeParse(thisDeviceId);
  return {
    deviceCount: devices.length,
    thisDeviceOn: id.success && devices.some((device) => device.id === id.data),
    typesOff: off.map((row) => row.type as SettingType),
    quietPeriods: periods.map((row) => ({
      id: row.id,
      startDay: row.start_day,
      endDay: row.end_day,
      startTime: row.start_time,
      endTime: row.end_time,
    })),
  };
}
