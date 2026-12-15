"use client";

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useState } from "react";

import { sendKeepingValues } from "@/lib/send-form";
import { useUnsavedChanges } from "@/lib/use-unsaved-changes";
import { Button, Input, Text } from "@/ui";

import { saveDraft, type DraftState } from "./actions";

export function DraftForm() {
  const t = useTranslations();
  const [text, setText] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [state, action, pending] = useActionState<DraftState, FormData>(saveDraft, null);
  // Unsaved: something typed that the server hasn't confirmed saving.
  const isSaved = state?.status === "saved" && submitted === text;
  const { leave } = useUnsavedChanges(text !== "" && !isSaved, t("unsaved.leave"));

  useEffect(() => {
    if (state?.status === "signed-out") leave(state.signInUrl, t("unsaved.sessionEnded"));
  }, [state, leave, t]);

  return (
    <form
      action={action}
      onSubmit={(event) => {
        setSubmitted(text);
        sendKeepingValues(event, action);
      }}
      className="flex flex-col gap-4"
    >
      <Input
        label={t("devSessionExpiry.label")}
        name="text"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {isSaved ? <Text tone="success">{t("devSessionExpiry.saved")}</Text> : null}
      <Button type="submit" loading={pending}>
        {t("devSessionExpiry.save")}
      </Button>
    </form>
  );
}
