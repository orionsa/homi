import "server-only";

import { isReleased } from "@/lib/release";

import { shoppingReleased } from "../(shell)/shopping/shopping-server";
import type { SetupReleases } from "./next-step";

/** Which features with a guided setup step are released, for next-step.ts. */
export async function setupReleases(): Promise<SetupReleases> {
  return {
    finance: await isReleased("finance"),
    shopping: await shoppingReleased(),
    notifications: await isReleased("notifications"),
  };
}
