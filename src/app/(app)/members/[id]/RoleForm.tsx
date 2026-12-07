"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";

import { Button, Text } from "@/ui";

import { changeRoleAction, type MemberFormState } from "../actions";

/**
 * "Make admin" for an adult, "Make adult" for an admin (spec 002, AC-3.5).
 * A refusal (for example the last admin, AC-3.6) shows as a message.
 */
export function RoleForm({ memberId, role }: { memberId: string; role: "admin" | "adult" }) {
  const t = useTranslations("members");
  const errors = useTranslations("identityErrors");
  const [state, action, pending] = useActionState<MemberFormState, FormData>(
    changeRoleAction,
    null,
  );
  const next = role === "admin" ? "adult" : "admin";
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="memberId" value={memberId} />
      <input type="hidden" name="role" value={next} />
      {state?.error ? (
        <div role="alert">
          <Text tone="danger">{errors(state.error)}</Text>
        </div>
      ) : null}
      <Button type="submit" variant="secondary" loading={pending} fullWidth>
        {t(next === "admin" ? "makeAdmin" : "makeAdult")}
      </Button>
    </form>
  );
}
