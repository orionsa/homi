import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { REQUEST_PATH_HEADER } from "@/lib/request-path";
import { safeNext, signInUrl } from "@/lib/safe-next";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentMember, type CurrentMember } from "@/modules/identity";

/**
 * Who is signed in (spec 001, US1; research R3). Pages and server actions use
 * these; the request proxy (src/proxy.ts) already keeps signed-out visitors
 * away from every page except sign-in, so these are the second line.
 */

/** The signed-in person, checked with Supabase's sign-in service, or null. Once per request. */
export const getSession = cache(async (): Promise<SignedInUser | null> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return { id: data.user.id, email: data.user.email ?? null };
});

/** The address being visited, as passed on by the request proxy. */
export async function currentPath(): Promise<string> {
  return safeNext((await headers()).get(REQUEST_PATH_HEADER));
}

/** The signed-in person; otherwise off to sign-in, coming back here afterwards. */
export async function requireUser(): Promise<SignedInUser> {
  const user = await getSession();
  if (!user) redirect(signInUrl(await currentPath()));
  return user;
}

/**
 * The signed-in person's member and house, or null (signed out, or no house).
 * Once per request. Used for their language and theme on every page.
 */
export const getMembership = cache(async (): Promise<CurrentMember | null> => {
  const user = await getSession();
  if (!user) return null;
  return withUserTransaction(user, getCurrentMember);
});

/** The signed-in person with their member and house; without a house, the no-house screen (AC-1.8). */
export async function requireMember(): Promise<{ user: SignedInUser } & CurrentMember> {
  const user = await requireUser();
  const current = await getMembership();
  if (!current) redirect("/no-house");
  return { user, ...current };
}

/**
 * What a server action returns when the session has ended. Forms show it
 * through useUnsavedChanges, which warns before leaving if there's unsaved
 * input, then go to sign-in and back (spec edge case "expired session").
 */
export type SignedOutResult = { status: "signed-out"; signInUrl: string };

/** For server actions: the signed-in person, or the "signed out" result to return. */
export async function userForAction(): Promise<SignedInUser | SignedOutResult> {
  const user = await getSession();
  if (user) return user;
  return { status: "signed-out", signInUrl: signInUrl(await currentPath()) };
}

export function isSignedOut(value: SignedInUser | SignedOutResult): value is SignedOutResult {
  return "status" in value && value.status === "signed-out";
}
