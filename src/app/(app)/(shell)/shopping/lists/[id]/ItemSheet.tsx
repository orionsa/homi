"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { isolate } from "@/lib/format";
import {
  BottomSheet,
  Button,
  Input,
  Select,
  Text,
  toast,
  Trash2,
  updateToast,
  type SelectOption,
} from "@/ui";

import { refreshScreen } from "../../../screen-refresh";
import { removeItemAction, restoreItemAction, updateItemAction } from "./actions";
import type { ShownItem } from "./shown";
import { useNotSaved } from "./not-saved";

/**
 * An item's sheet (spec 005, AC-1.3–1.5, AC-1.8): its quantity, note and
 * group, and "Remove from the list" with "Undo". Saving and removing wait for
 * the server; if it doesn't save, the sheet stays as it was and says so
 * (AC-1.7).
 */
export function ItemSheet({
  listId,
  item,
  existing,
  groupOptions,
  onClose,
}: {
  listId: string;
  item: ShownItem;
  /** Opened because the name was added again: it's already on the list (AC-1.8). */
  existing: boolean;
  groupOptions: SelectOption[];
  onClose: () => void;
}) {
  const t = useTranslations("shopping");
  const common = useTranslations("common");
  const errors = useTranslations("shoppingErrors");
  const notSaved = useNotSaved();
  const [quantity, setQuantity] = useState(item.quantity ?? "");
  const [note, setNote] = useState(item.note ?? "");
  const [group, setGroup] = useState<string>(item.group);
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);

  async function save() {
    setBusy("save");
    try {
      // Only what changed, so someone else's change to another field stays.
      const result = await updateItemAction(listId, {
        itemId: item.id,
        ...(quantity !== (item.quantity ?? "") ? { quantity } : {}),
        ...(note !== (item.note ?? "") ? { note } : {}),
        ...(group !== item.group ? { group } : {}),
      });
      if (result) {
        notSaved(() => void save(), result.error.code);
        return;
      }
      await refreshScreen();
      onClose();
    } catch {
      notSaved(() => void save());
    } finally {
      setBusy(null);
    }
  }

  async function restore(toastId: number) {
    const restored = t("item.restored", { name: isolate(item.name) });
    try {
      const result = await restoreItemAction(listId, item.id);
      if (result) {
        // Someone added the same name meanwhile: theirs stays (AC-1.8).
        const code = result.error.code;
        const message =
          code === "name-taken"
            ? t("item.alreadyBack", { name: isolate(item.name) })
            : errors(code);
        updateToast(toastId, { message, tone: "danger", action: undefined });
        return;
      }
      await refreshScreen();
      updateToast(toastId, { message: restored, tone: "success" });
    } catch {
      // No answer: "Try again" undoes once more.
      updateToast(toastId, {
        message: t("notSaved"),
        tone: "danger",
        action: { label: t("tryAgain"), pendingLabel: common("undoing"), onPress: restore },
      });
    }
  }

  async function remove() {
    setBusy("remove");
    try {
      const result = await removeItemAction(listId, item.id);
      if (result) {
        notSaved(() => void remove(), result.error.code);
        return;
      }
      await refreshScreen();
      onClose();
      toast({
        message: t("item.removed", { name: isolate(item.name) }),
        action: { label: t("undo"), pendingLabel: common("undoing"), onPress: restore },
      });
    } catch {
      notSaved(() => void remove());
    } finally {
      setBusy(null);
    }
  }

  return (
    <BottomSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("item.edit", { name: isolate(item.name) })}
      closeLabel={common("close")}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {existing ? (
          <div role="status">
            <Text tone="muted">{t("item.alreadyOnList")}</Text>
          </div>
        ) : null}
        <Input
          label={t("item.quantity")}
          hint={t("item.quantityHint")}
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
          maxLength={20}
        />
        <Input
          label={t("item.note")}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={100}
        />
        <Select
          label={t("item.group")}
          options={groupOptions}
          value={group}
          onChange={(event) => setGroup(event.target.value)}
        />
        <Button type="submit" loading={busy === "save"} disabled={busy !== null} fullWidth>
          {t("item.save")}
        </Button>
        <Button
          variant="danger"
          icon={Trash2}
          loading={busy === "remove"}
          disabled={busy !== null}
          onClick={() => void remove()}
          fullWidth
        >
          {t("item.remove")}
        </Button>
      </form>
    </BottomSheet>
  );
}
