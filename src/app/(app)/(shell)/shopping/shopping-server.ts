import "server-only";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { ZodError } from "zod";

import { getSession, requireMember } from "@/lib/auth";
import type { SignedInUser } from "@/lib/db/transaction";
import { isReleased, requireReleased } from "@/lib/release";
import { signInUrl } from "@/lib/safe-next";
import { isShoppingError, type ShoppingErrorCode } from "@/modules/shopping";

/**
 * What every shopping page and action shares (spec 005, contracts/routes.md).
 * Every shopping page starts with `shoppingPage()`, every action with
 * `shoppingAction()`: both answer "page not found" while the `shopping` or
 * the `finance` switch is off in production (AC-8.4; shopping needs money,
 * spec Assumptions).
 */

/** Whether shopping is released: its own switch and money's. */
export async function shoppingReleased(): Promise<boolean> {
  return (await isReleased("shopping")) && (await isReleased("finance"));
}

/** For a shopping page: the release switches, then the signed-in member and house. */
export async function shoppingPage() {
  await requireReleased("shopping");
  await requireReleased("finance");
  return requireMember();
}

/** For a shopping action: the release switches, then the signed-in person (or sign-in, back to `path`). */
export async function shoppingAction(path: string): Promise<SignedInUser> {
  if (!(await shoppingReleased())) notFound();
  const user = await getSession();
  if (!user) redirect(signInUrl(path));
  return user;
}

/** After any shopping change: every shopping page shows it on the next visit. */
export function revalidateShopping(): void {
  revalidatePath("/shopping", "layout");
}

/**
 * What a shopping screen shows when a change is refused: the shopping
 * module's refusal code ("shoppingErrors" in messages/*.json), or "invalid"
 * for input that fails its checks. Anything else is a real fault, thrown on.
 */
export function shoppingErrorOf(error: unknown): { code: ShoppingErrorCode; line?: string } {
  if (isShoppingError(error)) {
    return { code: error.code, ...(error.line === undefined ? {} : { line: error.line }) };
  }
  if (error instanceof ZodError) return { code: "invalid" };
  throw error;
}
