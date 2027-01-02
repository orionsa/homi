import type { Transaction } from "@/lib/db/transaction";

import { requireAdult } from "../current";
import { getAssistantSettings } from "./settings";

export type MyTelegram = {
  /** Whether the house uses the assistant: without it nobody connects (AC-1.3). */
  houseIsOn: boolean;
  linked: { name: string; since: Date } | null;
};

/** The caller's own linked Telegram account (spec 016, AC-1.3, AC-1.6). */
export async function getMyTelegram(tx: Transaction): Promise<MyTelegram> {
  const { member } = await requireAdult(tx);
  const { isOn } = await getAssistantSettings(tx);
  const link = await tx
    .selectFrom("assistant.telegram_links")
    .select(["telegram_name", "linked_at"])
    .where("member_id", "=", member.id)
    .where("ended_at", "is", null)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  return {
    houseIsOn: isOn,
    linked: link ? { name: link.telegram_name, since: link.linked_at } : null,
  };
}
