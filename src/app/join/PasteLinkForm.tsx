"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import { Button, Input } from "@/ui";

import { openPastedLinkAction, type PasteState } from "./actions";

/** Paste an invite link to open it (spec 002, AC-2.7). */
export function PasteLinkForm() {
  const t = useTranslations("join");
  const [state, action, pending] = useActionState<PasteState, FormData>(openPastedLinkAction, null);
  return (
    <form
      action={action}
      onSubmit={(event) => sendKeepingValues(event, action)}
      className="flex flex-col gap-4"
    >
      <Input
        label={t("pasteLabel")}
        name="link"
        required
        error={state?.error === "notALink" ? t("notALink") : undefined}
      />
      <Button type="submit" loading={pending} fullWidth>
        {t("open")}
      </Button>
    </form>
  );
}
