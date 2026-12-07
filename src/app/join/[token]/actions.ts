"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";

import { getSession, getSignInProfile } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { formErrorOf, type FormError } from "@/lib/form-errors";
import { isReleased } from "@/lib/release";
import { signInUrl } from "@/lib/safe-next";
import { acceptInvite, isInviteTokenShape } from "@/modules/identity";

export type JoinState = { error: FormError } | null;

/**
 * "Join" on an invite (spec 002, AC-2.3): joins as an adult, named from the
 * sign-in account until the "you" step, with a colour no one in the house
 * uses yet; then the "you" step. A link that stopped working meanwhile, or a
 * house joined in another tab, shows the invite page's own message (AC-2.4–2.6).
 */
export async function joinHouseAction(
  _previous: JoinState,
  formData: FormData,
): Promise<JoinState> {
  if (!(await isReleased("houses"))) notFound();
  const token = String(formData.get("token") ?? "");
  const invitePage = isInviteTokenShape(token) ? `/join/${token}` : "/join";
  const user = await getSession();
  if (!user) redirect(signInUrl(invitePage));

  const profile = await getSignInProfile();
  try {
    await withUserTransaction(user, (tx) =>
      acceptInvite(tx, token, { displayName: profile?.name ?? "?" }),
    );
  } catch (error) {
    const code = formErrorOf(error);
    // The page itself says why: the link no longer works, or one house only.
    if (code === "invite-invalid" || code === "already-in-house") redirect(invitePage);
    return { error: code };
  }

  revalidatePath("/", "layout");
  redirect("/setup/you");
}
