"use client";

import { useTranslations } from "next-intl";

import type { SeriesScope } from "@/modules/tasks";
import { BottomSheet, Button, Text } from "@/ui";

/**
 * "Just this one" or "From now on" (spec 007, AC-9.6, AC-9.7): asked when
 * saving or deleting an occurrence of a repeating task. Closing it does
 * nothing. A change to how the task repeats or who takes turns can only be
 * "from now on", so then "Just this one" is off and says why.
 */
export function ScopeDialog({
  open,
  onOpenChange,
  purpose,
  onChoose,
  onlyLater = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  purpose: "save" | "delete";
  onChoose: (scope: SeriesScope) => void;
  onlyLater?: boolean;
}) {
  const t = useTranslations("tasks.scope");
  const variant = purpose === "delete" ? "danger" : "primary";
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t(purpose === "delete" ? "deleteTitle" : "saveTitle")}
      closeLabel={t("close")}
    >
      <div className="flex flex-col gap-3 pb-2">
        <Button
          variant={onlyLater ? "secondary" : variant}
          disabled={onlyLater}
          onClick={() => onChoose("one")}
          fullWidth
        >
          {t("one")}
        </Button>
        {onlyLater ? (
          <Text variant="caption" tone="muted">
            {t("oneDisabled")}
          </Text>
        ) : null}
        <Button
          variant={onlyLater ? variant : "secondary"}
          onClick={() => onChoose("later")}
          fullWidth
        >
          {t("later")}
        </Button>
      </div>
    </BottomSheet>
  );
}
