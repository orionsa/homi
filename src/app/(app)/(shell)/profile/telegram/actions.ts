"use server";

import { revalidatePath } from "next/cache";

import { withUserTransaction } from "@/lib/db/transaction";
import { qrCode } from "@/lib/qr";
import { createConnectLink, disconnectTelegram, isAssistantError } from "@/modules/assistant";

import { assistantAction, currentSetup } from "../../assistant-server";

const PATH = "/profile/telegram";

export type ConnectResult =
  { url: string; qr: { path: string; size: number } } | { error: "off" | "not-set-up" };

/** "Connect Telegram" (spec 016, AC-1.4, AC-1.5): a new one-time address on the bot, and its code to scan. */
export async function connectTelegramAction(): Promise<ConnectResult> {
  const user = await assistantAction(PATH);
  const setup = currentSetup();
  if (!setup) return { error: "not-set-up" };
  try {
    const { code } = await withUserTransaction(user, createConnectLink);
    const url = `https://t.me/${setup.telegram.username}?start=${code}`;
    return { url, qr: qrCode(url) };
  } catch (error) {
    if (isAssistantError(error)) return { error: "off" };
    throw error;
  }
}

/** "Disconnect", once the person said yes (AC-1.6): at once, even where the bot isn't set up. */
export async function disconnectTelegramAction(): Promise<void> {
  const user = await assistantAction(PATH);
  await withUserTransaction(user, disconnectTelegram);
  revalidatePath(PATH);
}
