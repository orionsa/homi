"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import { Button, Input, Text } from "@/ui";

import { signInWithPassword, type SignInState } from "./actions";

/** The test users' email and password form (outside production only). */
export function PasswordForm({ next }: { next: string }) {
  const t = useTranslations("signIn");
  const [state, action, pending] = useActionState<SignInState, FormData>(signInWithPassword, null);
  return (
    <form
      action={action}
      onSubmit={(event) => sendKeepingValues(event, action)}
      className="flex flex-col gap-4"
    >
      <Text variant="caption" tone="muted">
        {t("testOnly")}
      </Text>
      <input type="hidden" name="next" value={next} />
      <Input label={t("email")} name="email" type="email" autoComplete="username" required />
      <Input
        label={t("password")}
        name="password"
        type="password"
        autoComplete="current-password"
        required
      />
      {state?.error ? (
        <div role="alert">
          <Text tone="danger">{t(state.error)}</Text>
        </div>
      ) : null}
      <Button type="submit" loading={pending} fullWidth>
        {t("submit")}
      </Button>
    </form>
  );
}
