"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import type { DeletedKind } from "@/modules/finance";
import { Button, Text, toast } from "@/ui";

import type { MoneyFormError } from "../../expenses/actions";
import { restoreDeletedAction } from "./actions";

/** "Restore" on one deleted record; the list then shows it gone (AC-1.7). */
export function RestoreButton({ kind, id, name }: { kind: DeletedKind; id: string; name: string }) {
  const t = useTranslations("money.deletedPage");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<MoneyFormError | null>(null);

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant="secondary"
        size="sm"
        loading={pending}
        aria-label={`${t("restore")} ${name}`}
        onClick={() =>
          startTransition(async () => {
            const result = await restoreDeletedAction(kind, id);
            if (result) {
              setError(result.error);
              return;
            }
            toast({ message: t("restored"), tone: "success" });
            router.refresh();
          })
        }
      >
        {t("restore")}
      </Button>
      {error ? (
        <div role="alert">
          <Text tone="danger" variant="caption">
            {errors(error.code)}
          </Text>
        </div>
      ) : null}
    </div>
  );
}
