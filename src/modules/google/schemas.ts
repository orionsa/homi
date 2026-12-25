import { z } from "zod";

/**
 * The google module's input checks (spec 011, data-model.md). The database
 * checks the same limits again (migration 0040).
 */

/** What Google's screen gave back, for a new connection (AC-1.2). */
export const driveGrantSchema = z.object({
  /** The connected Google account's address. */
  email: z.email().max(320),
  /** Google's refresh token, as it came: encrypted before it's stored, never logged. */
  refreshToken: z.string().min(1).max(2048),
});

export type DriveGrant = z.infer<typeof driveGrantSchema>;
