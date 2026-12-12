import "server-only";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ZodError } from "zod";

import { getSession, requireMember } from "@/lib/auth";
import type { SignedInUser } from "@/lib/db/transaction";
import { isReleased, requireReleased } from "@/lib/release";
import { signInUrl } from "@/lib/safe-next";
import { isFinanceError, type Category, type FinanceErrorCode } from "@/modules/finance";

/**
 * What every money page and action shares (spec 003, contracts/routes.md).
 * Every money page starts with `moneyPage()`, every action with
 * `moneyAction()`: both answer "page not found" while the `finance` switch
 * is off in production (FR-029, AC-9.5).
 */

/** For a money page: the release switch, then the signed-in member and house. */
export async function moneyPage() {
  await requireReleased("finance");
  return requireMember();
}

/** For a money action: the release switch, then the signed-in person (or sign-in, back to `path`). */
export async function moneyAction(path: string): Promise<SignedInUser> {
  if (!(await isReleased("finance"))) notFound();
  const user = await getSession();
  if (!user) redirect(signInUrl(path));
  return user;
}

/** After any money change: every money page, and home (its cards), show it on the next visit (AC-1.6). */
export function revalidateMoney(): void {
  revalidatePath("/money", "layout");
  revalidatePath("/");
}

/**
 * What a money form shows when saving is refused: the finance module's
 * refusal code ("financeErrors" in messages/*.json), or "invalid" for input
 * that fails its checks. Anything else is a real fault, thrown on to the
 * friendly error page.
 */
export function moneyErrorOf(error: unknown): {
  code: FinanceErrorCode;
  remaining?: number;
} {
  if (isFinanceError(error)) {
    return error.remaining === undefined
      ? { code: error.code }
      : { code: error.code, remaining: error.remaining };
  }
  if (error instanceof ZodError) return { code: "invalid" };
  throw error;
}

/** A function giving each category's name in the person's language: its own name, or its default's translation. */
export async function categoryNamer(): Promise<(category: Category) => string> {
  const t = await getTranslations("financeCategories");
  return (category) =>
    category.name ?? (category.defaultKey ? t(category.defaultKey) : category.emoji);
}
