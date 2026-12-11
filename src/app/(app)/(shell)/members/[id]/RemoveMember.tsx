"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useState } from "react";

import { isolate } from "@/lib/format";
import { Button, Dialog, Text, Trash2 } from "@/ui";

import { removeMemberAction, type MemberFormState } from "../actions";

/**
 * "Remove from the house", after a confirmation (spec 002, AC-3.7): the
 * member leaves every list; what they did stays, as a former member.
 */
export function RemoveMember({ memberId, name }: { memberId: string; name: string }) {
  const t = useTranslations("members");
  const errors = useTranslations("identityErrors");
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<MemberFormState, FormData>(
    removeMemberAction,
    null,
  );
  const remove = () => {
    const form = new FormData();
    form.set("memberId", memberId);
    startTransition(() => action(form));
  };
  return (
    <div className="flex flex-col gap-2">
      {state?.error ? (
        <div role="alert">
          <Text tone="danger">{errors(state.error)}</Text>
        </div>
      ) : null}
      <Button
        variant="danger"
        icon={Trash2}
        loading={pending}
        onClick={() => setOpen(true)}
        fullWidth
      >
        {t("remove")}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t("removeTitle", { name: isolate(name) })}
        description={t("removeText")}
        confirmLabel={t("removeConfirm")}
        cancelLabel={t("cancel")}
        tone="danger"
        onConfirm={remove}
      />
    </div>
  );
}
