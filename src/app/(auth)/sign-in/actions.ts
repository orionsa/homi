"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { isProduction, parseEnv } from "@/lib/env";
import { safeNext } from "@/lib/safe-next";
import { isSignInBlocked, recordFailedSignIn } from "@/lib/sign-in-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { signInError, type SignInError } from "./sign-in-error";

/**
 * Sign-in actions (spec 001, AC-1.6, AC-1.7, FR-006; research R3).
 * Every input is checked here; the browser is never trusted.
 */

export type SignInState = { error: SignInError } | null;

const passwordSignInSchema = z.object({
  email: z.email().max(320),
  password: z.string().min(1).max(200),
  next: z.string().max(2048).optional(),
});

/**
 * Email and password, for test users outside production only (AC-1.7). In
 * production it refuses even if called directly (the Supabase project also
 * has email sign-in switched off there). A wrong password and an unknown
 * email get the same answer, so it never reveals who has an account (FR-006).
 * Five failures for one email within 15 minutes refuse further attempts for
 * a while (AC-7.8, FR-048).
 */
export async function signInWithPassword(
  _previous: SignInState,
  formData: FormData,
): Promise<SignInState> {
  if (isProduction(parseEnv(process.env))) return { error: "invalid" };
  const parsed = passwordSignInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    next: formData.get("next") ?? undefined,
  });
  if (!parsed.success) return { error: "invalid" };

  // Too many recent failures for this email: refuse without asking Supabase,
  // even if the password is right this time (AC-7.8, src/lib/sign-in-limit.ts).
  if (await isSignInBlocked(parsed.data.email)) return { error: "tooMany" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });
  if (error) {
    // Supabase's own refusal (429) isn't a wrong password, so it isn't counted.
    if (signInError(error) === "invalid") await recordFailedSignIn(parsed.data.email);
    return { error: signInError(error) };
  }
  redirect(safeNext(parsed.data.next));
}

/** Starts Google sign-in; Google sends the person back to /auth/callback (AC-1.6). */
export async function signInWithGoogle(formData: FormData): Promise<void> {
  const env = parseEnv(process.env);
  const next = safeNext(formData.get("next"));
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${env.appUrl}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  if (error || !data.url) redirect("/sign-in?error=google");
  redirect(data.url);
}
