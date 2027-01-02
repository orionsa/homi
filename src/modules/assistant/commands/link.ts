import { createHash, randomBytes } from "node:crypto";

import { sql } from "kysely";

import type { SignedInUser, Transaction } from "@/lib/db/transaction";
import type { Language } from "@/modules/identity";

import { requireAdult } from "../current";
import { AssistantError, refusalsAsAssistantErrors } from "../errors";
import { getAssistantSettings } from "../queries/settings";

const hashOf = (code: string) => createHash("sha256").update(code).digest("hex");

/**
 * "Connect Telegram" (spec 016, AC-1.4, AC-1.5; research R8): a one-time code for
 * the caller, which works for 10 minutes and ends the ones made before it. Only
 * its hash is stored.
 */
export async function createConnectLink(tx: Transaction): Promise<{ code: string }> {
  const { member, house } = await requireAdult(tx);
  if (!(await getAssistantSettings(tx)).isOn) throw new AssistantError("off");
  const code = randomBytes(32).toString("base64url");
  await tx
    .updateTable("assistant.connect_links")
    .set({ expires_at: sql<Date>`now()` })
    .where("member_id", "=", member.id)
    .where("used_at", "is", null)
    .where("expires_at", ">", sql<Date>`now()`)
    .execute();
  await tx
    .insertInto("assistant.connect_links")
    .values({ house_id: house.id, member_id: member.id, code_hash: hashOf(code) })
    .execute();
  return { code };
}

/** "Disconnect" (AC-1.6): takes effect at once. Without a link there's nothing to do. */
export async function disconnectTelegram(tx: Transaction): Promise<void> {
  await refusalsAsAssistantErrors(() => sql`select assistant.disconnect()`.execute(tx));
}

export type Linked =
  | { result: "linked"; user: SignedInUser; language: Language }
  | { result: "expired" }
  | { result: "taken"; language: Language };

/**
 * "Start" in Telegram, with a code (AC-1.4 to AC-1.8). Runs as the signed-out
 * role: only the code says who it's for, and the database decides.
 */
export async function useConnectLink(
  tx: Transaction,
  input: { code: string; telegramUserId: number; telegramName: string },
): Promise<Linked> {
  const { rows } = await sql<{
    result: Linked["result"];
    user_id: string;
    email: string | null;
    language: Language;
  }>`select * from assistant.use_connect_link(
    ${hashOf(input.code)}, ${input.telegramUserId}::bigint, ${input.telegramName})`.execute(tx);
  const row = rows[0]!;
  switch (row.result) {
    case "linked":
      return {
        result: "linked",
        user: { id: row.user_id, email: row.email ?? undefined },
        language: row.language,
      };
    case "taken":
      return { result: "taken", language: row.language };
    case "expired":
      return { result: "expired" };
  }
}

export type Sender =
  | { state: "linked"; user: SignedInUser; language: Language }
  | { state: "off"; language: Language }
  | { state: "unknown" };

/** Who a Telegram account is, asked for every message and press (AC-5.1, AC-5.5; research R7). */
export async function senderOf(tx: Transaction, telegramUserId: number): Promise<Sender> {
  const { rows } = await sql<{
    state: Sender["state"];
    user_id: string;
    email: string | null;
    language: Language;
  }>`select * from assistant.sender_of(${telegramUserId}::bigint)`.execute(tx);
  const row = rows[0]!;
  switch (row.state) {
    case "linked":
      return {
        state: "linked",
        user: { id: row.user_id, email: row.email ?? undefined },
        language: row.language,
      };
    case "off":
      return { state: "off", language: row.language };
    case "unknown":
      return { state: "unknown" };
  }
}
