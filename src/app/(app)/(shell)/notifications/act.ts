import "server-only";

import { getTranslations } from "next-intl/server";

import { getMembership } from "@/lib/auth";
import type { SignedInUser } from "@/lib/db/transaction";
import { formatDate, isolate } from "@/lib/format";

import { documentsReleased } from "../documents/documents-server";
import { runAction } from "./act-core";

export { ACTING_ACTIONS, actionsThatApply, isActing, type ActingAction } from "./act-core";

/** What a button did, said in the person's language. */
export type ActOutcome =
  | { status: "done"; message: string }
  | { status: "refused"; message: string }
  | { status: "not-found" };

/**
 * Does one button of one of the signed-in person's notifications (spec 008,
 * AC-3.8; act-core.ts), and says what happened in their language: the
 * action route and the list's buttons both call it.
 */
export async function actOnNotification(
  user: SignedInUser,
  notificationId: string,
  action: string,
): Promise<ActOutcome> {
  const current = await getMembership();
  if (!current) return { status: "not-found" };
  const result = await runAction(
    user,
    current.member.id,
    notificationId,
    action,
    undefined,
    await documentsReleased(),
  );
  if (result.status === "not-found") return result;
  const t = await getTranslations("notifications.act");
  if (result.status === "refused") {
    const name = isolate(result.values?.name ?? "");
    return { status: "refused", message: t(`refused.${result.refusal}`, { name }) };
  }
  const { remindAt } = result.values;
  const values = {
    title: isolate(result.values.title ?? ""),
    bill: isolate(result.values.bill ?? ""),
    // When a snooze comes back, on the house's calendar (spec 010).
    date: isolate(remindAt ? formatDate(remindAt, current.house.timeZone) : ""),
  };
  return { status: "done", message: t(`done.${result.action}`, values) };
}
