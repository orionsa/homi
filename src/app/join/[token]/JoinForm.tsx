"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";

import { Button, Text } from "@/ui";

import { joinHouseAction, type JoinState } from "./actions";

/** "Join" and "Not now" on an invite (spec 002, AC-2.2, AC-2.3). */
export function JoinForm({ token }: { token: string }) {
  const t = useTranslations("join");
  const errors = useTranslations("identityErrors");
  const [state, action, pending] = useActionState<JoinState, FormData>(joinHouseAction, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="token" value={token} />
      {state?.error ? (
        <div role="alert">
          <Text tone="danger">{errors(state.error)}</Text>
        </div>
      ) : null}
      <Button type="submit" loading={pending} fullWidth>
        {t("join")}
      </Button>
      <Button href="/no-house" variant="ghost" fullWidth>
        {t("notNow")}
      </Button>
    </form>
  );
}
