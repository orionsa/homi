import { z } from "zod";

/**
 * The google module's input checks (specs 011 and 013, data-model.md). The
 * database checks the same limits again (migrations 0040 and 0045).
 */

/** What Google's screen gave back, for a new connection to Drive or Calendar (AC-1.2 of both). */
export const connectGrantSchema = z.object({
  /** The connected Google account's address. */
  email: z.email().max(320),
  /** Google's refresh token, as it came: encrypted before it's stored, never logged. */
  refreshToken: z.string().min(1).max(2048),
});

export type ConnectGrant = z.infer<typeof connectGrantSchema>;
