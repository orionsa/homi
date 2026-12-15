"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { sendKeepingValues } from "@/lib/send-form";

import { Button, Input, Text, Trash2 } from "@/ui";

import { deleteHouseAction, type DeleteHouseState } from "./actions";

/**
 * "Delete house" (spec 002, AC-5.1): the admin types the house's name; the
 * button stays disabled until it matches exactly.
 */
export function DeleteHouse({ houseName }: { houseName: string }) {
  const t = useTranslations("houseSettings");
  const errors = useTranslations("identityErrors");
  const [state, action, pending] = useActionState<DeleteHouseState, FormData>(
    deleteHouseAction,
    null,
  );
  const [typed, setTyped] = useState("");
  const matches = typed.trim() === houseName;
  return (
    <form
      action={action}
      onSubmit={(event) => sendKeepingValues(event, action)}
      className="flex flex-col gap-3"
    >
      <Input
        label={t("deleteLabel")}
        hint={t("deleteHint", { name: houseName })}
        name="typedName"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        autoComplete="off"
      />
      {state?.error ? (
        <div role="alert">
          <Text tone="danger">{errors(state.error)}</Text>
        </div>
      ) : null}
      <Button
        type="submit"
        variant="danger"
        icon={Trash2}
        disabled={!matches}
        loading={pending}
        fullWidth
      >
        {t("deleteButton")}
      </Button>
    </form>
  );
}
