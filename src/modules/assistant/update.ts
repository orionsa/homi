import { z } from "zod";

/**
 * The parts of Telegram's calls that Homi reads (spec 016,
 * contracts/assistant.md). Everything else in them is left out here, so it
 * can't be used or logged by mistake.
 */
const chatSchema = z.object({ id: z.int(), type: z.string() });
const fromSchema = z.object({
  id: z.int().positive(),
  first_name: z.string(),
  username: z.string().optional(),
});
const messageSchema = z.object({
  message_id: z.int(),
  /** When it was sent, in seconds. */
  date: z.int().positive(),
  chat: chatSchema,
  from: fromSchema.optional(),
  text: z.string().optional(),
});
const pressSchema = z.object({
  id: z.string(),
  from: fromSchema,
  message: z.object({ message_id: z.int(), chat: chatSchema }).optional(),
  data: z.string().optional(),
});

export const updateSchema = z.object({
  message: messageSchema.optional(),
  callback_query: pressSchema.optional(),
  my_chat_member: z.object({ chat: chatSchema }).optional(),
});
export type Update = z.infer<typeof updateSchema>;
export type Message = z.infer<typeof messageSchema>;
export type Press = z.infer<typeof pressSchema>;
export type From = z.infer<typeof fromSchema>;

/** `/start`, with the code from a connect link if there is one. */
export function startOf(text: string | undefined): { code: string | null } | null {
  const match = /^\/start(?:@\w+)?(?:\s+(\S+))?\s*$/.exec(text ?? "");
  return match ? { code: match[1] ?? null } : null;
}

/** "@noa", or the first name for an account without one. */
export const telegramNameOf = ({ username, first_name }: From): string =>
  (username ? `@${username}` : first_name.trim()).slice(0, 100) || "Telegram";

/** What a button carries: Undo, or an answer to a question (contracts/assistant.md). */
export function pressOf(
  data: string | undefined,
):
  | { kind: "undo"; messageId: string }
  | { kind: "answer"; questionId: string; option: number }
  | null {
  const [kind, id, option] = (data ?? "").split(":");
  if (!z.uuid().safeParse(id).success) return null;
  if (kind === "u" && option === undefined) return { kind: "undo", messageId: id! };
  if (kind === "q" && /^\d{1,3}$/.test(option ?? "")) {
    return { kind: "answer", questionId: id!, option: Number(option) };
  }
  return null;
}
