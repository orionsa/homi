import { z } from "zod";

import type { Transaction } from "@/lib/db/transaction";

import { requireAdult } from "../current";
import { AssistantError, refusalsAsAssistantErrors } from "../errors";

const inputSchema = z.strictObject({ on: z.boolean() });

/**
 * Turns the assistant on or off for the caller's house (spec 016, AC-1.1,
 * AC-1.2): admins only, which the database checks too. Turning it off stops
 * every adult's messages at once and keeps their links, so turning it on again
 * brings them back (AC-5.5).
 */
export async function setAssistant(tx: Transaction, input: unknown): Promise<void> {
  const { on } = inputSchema.parse(input);
  const { house, member } = await requireAdult(tx);
  if (member.role !== "admin") throw new AssistantError("not_admin");
  await refusalsAsAssistantErrors(() =>
    tx
      .insertInto("assistant.house_settings")
      .values({ house_id: house.id, is_on: on })
      .onConflict((conflict) => conflict.column("house_id").doUpdateSet({ is_on: on }))
      .execute(),
  );
}
