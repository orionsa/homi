"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";

import { Button, Text } from "@/ui";

import { cancelInviteAction, type MemberFormState } from "./actions";

export type PendingInviteRow = {
  id: string;
  /** "Made by Dana", already translated. */
  createdBy: string;
  /** "Works until 14 December, 18:30", already translated. */
  expires: string;
};

/**
 * The house's invite links that still work (spec 002, AC-3.2), each with who
 * made it, when it stops working, and "Cancel link". A cancelled link stops
 * working at once and leaves the list.
 */
export function PendingInvites({ invites }: { invites: PendingInviteRow[] }) {
  const t = useTranslations("members");
  if (invites.length === 0) return <Text tone="muted">{t("pendingNone")}</Text>;
  return (
    <ul className="flex flex-col gap-3">
      {invites.map((invite) => (
        <li key={invite.id} data-testid="pending-invite">
          <PendingInviteItem invite={invite} />
        </li>
      ))}
    </ul>
  );
}

function PendingInviteItem({ invite }: { invite: PendingInviteRow }) {
  const t = useTranslations("members");
  const errors = useTranslations("identityErrors");
  const [state, action, pending] = useActionState<MemberFormState, FormData>(
    cancelInviteAction,
    null,
  );
  return (
    <form action={action} className="flex items-center justify-between gap-3">
      <input type="hidden" name="inviteId" value={invite.id} />
      <div className="flex min-w-0 flex-col">
        <Text truncate>{invite.createdBy}</Text>
        <Text variant="caption" tone="muted">
          {invite.expires}
        </Text>
        {state?.error ? (
          <div role="alert">
            <Text variant="caption" tone="danger">
              {errors(state.error)}
            </Text>
          </div>
        ) : null}
      </div>
      <Button type="submit" variant="ghost" size="sm" loading={pending}>
        {t("cancelInvite")}
      </Button>
    </form>
  );
}
