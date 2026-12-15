"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import { Button, Input, Text, toast } from "@/ui";

import type { MoneyFormError } from "../../expenses/actions";
import { UndoDelete } from "../../UndoDelete";
import {
  deleteTagAction,
  renameTagAction,
  restoreTagAction,
  setTagArchivedAction,
  type RenameTagState,
} from "../actions";

/**
 * Renaming, archiving and deleting a tag (spec 003, AC-6.5–6.7). A tag on
 * expenses can't be deleted: archiving is offered instead.
 */
export function ManageTag({
  tagId,
  name,
  archived,
  inUse,
}: {
  tagId: string;
  name: string;
  archived: boolean;
  inUse: boolean;
}) {
  const t = useTranslations("money.tagsPage");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const [state, action, pending] = useActionState<RenameTagState, FormData>(renameTagAction, null);
  const [archiving, startArchiving] = useTransition();
  const [error, setError] = useState<MoneyFormError | null>(null);
  const handled = useRef<unknown>(null);

  useEffect(() => {
    if (state && "done" in state && handled.current !== state) {
      handled.current = state;
      toast({ message: t("renamed"), tone: "success" });
      router.refresh();
    }
  }, [state, router, t]);

  function setArchived(next: boolean) {
    startArchiving(async () => {
      const result = await setTagArchivedAction(tagId, next);
      if (result) {
        setError(result.error);
        return;
      }
      toast({ message: next ? t("archivedDone") : t("unarchivedDone"), tone: "success" });
      router.refresh();
    });
  }

  const renameError = state && "error" in state ? state.error : null;
  return (
    <div className="flex flex-col gap-6">
      <form
        action={action}
        onSubmit={(event) => sendKeepingValues(event, action)}
        className="flex flex-col gap-3"
      >
        <input type="hidden" name="tagId" value={tagId} />
        <Input
          label={t("rename")}
          name="name"
          defaultValue={name}
          maxLength={40}
          required
          error={renameError ? errors(renameError.code, { remaining: "" }) : undefined}
        />
        <div>
          <Button type="submit" variant="secondary" loading={pending}>
            {t("renameSave")}
          </Button>
        </div>
      </form>
      {error ? (
        <div role="alert">
          <Text tone="danger">{errors(error.code, { remaining: "" })}</Text>
        </div>
      ) : null}
      <div>
        <Button variant="secondary" loading={archiving} onClick={() => setArchived(!archived)}>
          {archived ? t("unarchive") : t("archive")}
        </Button>
      </div>
      {inUse ? (
        <Text tone="muted">{t("inUse")}</Text>
      ) : (
        <UndoDelete
          remove={deleteTagAction.bind(null, tagId)}
          restore={restoreTagAction.bind(null, tagId)}
          to="/money/tags"
          labels={{ button: t("delete"), deleted: t("deleted"), restored: t("restored") }}
        />
      )}
    </div>
  );
}
