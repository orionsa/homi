import type { ReactNode } from "react";

import { requireMember } from "@/lib/auth";

/**
 * Every members-only page sits under this layout (contracts/routes.md): it
 * sends signed-out visitors to sign-in and people without a house to
 * /no-house (AC-1.1, AC-1.8), once, before any page renders.
 */
export default async function MembersLayout({ children }: { children: ReactNode }) {
  await requireMember();
  return children;
}
