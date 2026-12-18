import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { withUserTransaction, type SignedInUser } from "@/lib/db/transaction";
import { googlePictureUrl } from "@/lib/photos/storage";
import { NO_SWITCHES, readReleaseSwitches, type ReleaseSwitches } from "@/lib/release-switches";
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

/**
 * What the sign-in account says about the person, to prefill their profile
 * (spec 002, AC-1.4): the name Google gave, else the part of the email before
 * "@", at most 40 characters; and whether Google has a picture of them
 * (src/app/photos/google). Test logins have no Google name or picture.
 */
export const getSignInProfile = cache(
  async (): Promise<{ name: string; hasGooglePicture: boolean } | null> => {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;
    const metadata = data.user.user_metadata as Record<string, unknown>;
    const given = [metadata.full_name, metadata.name].find(
      (value): value is string => typeof value === "string" && value.trim() !== "",
    );
    const name = (given ?? (data.user.email ?? "").split("@")[0] ?? "").trim().slice(0, 40);
    return { name: name || "?", hasGooglePicture: googlePictureUrl(metadata) !== null };
  },
);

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
 * What almost every page needs from the database, read in one transaction once
 * per request (spec 006, T006; research R2, step 2): the person's member and
 * house, and every release switch. The server and the database are far enough
 * apart that each transaction costs several network round trips, so reading
 * these together saves a transaction on every page.
 */
const readRequestBasics = cache(
  async (): Promise<{ membership: CurrentMember | null; switches: ReleaseSwitches }> => {
    const user = await getSession();
    if (!user) return { membership: null, switches: NO_SWITCHES };
    return withUserTransaction(user, async (tx) => ({
      membership: await getCurrentMember(tx),
      switches: await readReleaseSwitches(tx),
    }));
  },
);

/**
 * The signed-in person's member and house, or null (signed out, or no house).
 * Once per request. Used for their language and theme on every page.
 */
export async function getMembership(): Promise<CurrentMember | null> {
  return (await readRequestBasics()).membership;
}

/**
 * Which features are switched on in production, for this request; all off when
 * signed out. Pages ask through `isReleased` in src/lib/release.ts.
 */
export async function getReleaseSwitches(): Promise<ReleaseSwitches> {
  return (await readRequestBasics()).switches;
}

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
