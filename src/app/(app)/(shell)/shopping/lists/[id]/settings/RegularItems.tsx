"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition, type FormEvent } from "react";

import { isolate } from "@/lib/format";
import {
  BottomSheet,
  Button,
  Checkbox,
  ChevronDown,
  ChevronUp,
  Chip,
  IconButton,
  Input,
  Select,
  Text,
  toast,
  Trash2,
  UserText,
  type SelectOption,
} from "@/ui";

import { useNotSaved } from "../not-saved";
import { moveRegularItemAction, removeRegularItemAction, saveRegularItemAction } from "./actions";

export type ShownRegularItem = {
  id: string;
  name: string;
  group: string;
  groupName: string;
  defaultQuantity: string | null;
  isNotMust: boolean;
};

type Fields = { name: string; group: string; defaultQuantity: string; isNotMust: boolean };

/**
 * A recurring list's regular items (spec 005, AC-3.1, AC-3.2): in their
 * order, with up and down; each opens a sheet to change or remove it; a form
 * adds one. Every change applies from the next list on.
 */
export function RegularItems({
  listId,
  items,
  groupOptions,
}: {
  listId: string;
  items: ShownRegularItem[];
  groupOptions: SelectOption[];
}) {
  const t = useTranslations("shopping.listSettings");
  const notSaved = useNotSaved();
  const [open, setOpen] = useState<ShownRegularItem | null>(null);
  const [pending, startTransition] = useTransition();

  const move = (item: ShownRegularItem, by: -1 | 1) =>
    startTransition(async () => {
      try {
        const result = await moveRegularItemAction(listId, item.id, by);
        if (result) notSaved(() => move(item, by), result.error.code);
      } catch {
        notSaved(() => move(item, by));
      }
    });

  return (
    <div className="flex flex-col gap-4">
      {items.length === 0 ? (
        <Text tone="muted">{t("regularEmpty")}</Text>
      ) : (
        <ol className="flex flex-col gap-1" aria-label={t("regularLabel")}>
          {items.map((item, index) => (
            <li key={item.id} className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <Button
                  variant="ghost"
                  wrap
                  aria-label={t("edit", { name: item.name })}
                  onClick={() => setOpen(item)}
                >
                  <span className="flex flex-wrap items-center gap-x-2">
                    <UserText>{item.name}</UserText>
                    <Text as="span" variant="caption" tone="muted">
                      {item.defaultQuantity ? (
                        <>
                          <UserText>{item.defaultQuantity}</UserText>
                          {" · "}
                        </>
                      ) : null}
                      {item.groupName}
                    </Text>
                    {item.isNotMust ? <Chip tone="neutral">{t("notMust")}</Chip> : null}
                  </span>
                </Button>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <IconButton
                  icon={ChevronUp}
                  label={t("moveUp", { name: item.name })}
                  variant="ghost"
                  disabled={index === 0 || pending}
                  onClick={() => move(item, -1)}
                />
                <IconButton
                  icon={ChevronDown}
                  label={t("moveDown", { name: item.name })}
                  variant="ghost"
                  disabled={index === items.length - 1 || pending}
                  onClick={() => move(item, 1)}
                />
              </div>
            </li>
          ))}
        </ol>
      )}

      <AddRegularItem listId={listId} groupOptions={groupOptions} />

      {open ? (
        <RegularItemSheet
          key={open.id}
          listId={listId}
          item={open}
          groupOptions={groupOptions}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </div>
  );
}

/** The fields of a regular item: name, group, default quantity, not-must (AC-3.1). */
function ItemFields({
  idPrefix,
  fields,
  onChange,
  nameError,
  groupOptions,
}: {
  idPrefix: string;
  fields: Fields;
  onChange: (fields: Fields) => void;
  nameError?: string;
  groupOptions: SelectOption[];
}) {
  const t = useTranslations("shopping.listSettings");
  return (
    <>
      <Input
        id={`${idPrefix}-name`}
        label={t("itemName")}
        value={fields.name}
        onChange={(event) => onChange({ ...fields, name: event.target.value })}
        error={nameError}
        maxLength={60}
        required
      />
      <Select
        label={t("itemGroup")}
        options={groupOptions}
        value={fields.group}
        onChange={(event) => onChange({ ...fields, group: event.target.value })}
      />
      <Input
        label={t("itemQuantity")}
        hint={t("itemQuantityHint")}
        value={fields.defaultQuantity}
        onChange={(event) => onChange({ ...fields, defaultQuantity: event.target.value })}
        maxLength={20}
      />
      <Checkbox
        label={t("itemNotMust")}
        checked={fields.isNotMust}
        onCheckedChange={(isNotMust) => onChange({ ...fields, isNotMust })}
      />
    </>
  );
}

/** Saves the fields; a name problem comes back as the name's error. */
function useSaveFields(listId: string, regularItemId?: string) {
  const errors = useTranslations("shoppingErrors");
  const notSaved = useNotSaved();
  const [nameError, setNameError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  async function save(fields: Fields, idPrefix: string): Promise<boolean> {
    if (fields.name.trim() === "") {
      setNameError(errors("invalid"));
      document.getElementById(`${idPrefix}-name`)?.focus();
      return false;
    }
    setSaving(true);
    try {
      const result = await saveRegularItemAction(listId, {
        ...(regularItemId ? { regularItemId } : {}),
        ...fields,
      });
      if (result) {
        const code = result.error.code;
        if (code === "name-taken" || code === "invalid") {
          setNameError(errors(code));
          document.getElementById(`${idPrefix}-name`)?.focus();
        } else notSaved(() => void save(fields, idPrefix), code);
        return false;
      }
      return true;
    } catch {
      notSaved(() => void save(fields, idPrefix));
      return false;
    } finally {
      setSaving(false);
    }
  }
  return { save, saving, nameError, clearNameError: () => setNameError(undefined) };
}

const EMPTY: Fields = { name: "", group: "other", defaultQuantity: "", isNotMust: false };

function AddRegularItem({
  listId,
  groupOptions,
}: {
  listId: string;
  groupOptions: SelectOption[];
}) {
  const t = useTranslations("shopping.listSettings");
  const [fields, setFields] = useState<Fields>(EMPTY);
  const { save, saving, nameError, clearNameError } = useSaveFields(listId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const added = fields.name.trim();
    if (await save(fields, "add-regular")) {
      toast({ message: t("added", { name: isolate(added) }), tone: "success" });
      // Ready for the next one, in the same group.
      setFields({ ...EMPTY, group: fields.group });
      document.getElementById("add-regular-name")?.focus();
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      noValidate
      className="flex flex-col gap-4"
      aria-labelledby="add-regular"
    >
      <Text variant="label" as="h3" id="add-regular">
        {t("addRegular")}
      </Text>
      <ItemFields
        idPrefix="add-regular"
        fields={fields}
        onChange={(next) => {
          setFields(next);
          clearNameError();
        }}
        nameError={nameError}
        groupOptions={groupOptions}
      />
      <div>
        <Button type="submit" variant="secondary" loading={saving}>
          {t("add")}
        </Button>
      </div>
    </form>
  );
}

function RegularItemSheet({
  listId,
  item,
  groupOptions,
  onClose,
}: {
  listId: string;
  item: ShownRegularItem;
  groupOptions: SelectOption[];
  onClose: () => void;
}) {
  const t = useTranslations("shopping.listSettings");
  const common = useTranslations("common");
  const notSaved = useNotSaved();
  const [fields, setFields] = useState<Fields>({
    name: item.name,
    group: item.group,
    defaultQuantity: item.defaultQuantity ?? "",
    isNotMust: item.isNotMust,
  });
  const { save, saving, nameError, clearNameError } = useSaveFields(listId, item.id);
  const [removing, setRemoving] = useState(false);

  async function remove() {
    setRemoving(true);
    try {
      const result = await removeRegularItemAction(listId, item.id);
      if (result) {
        notSaved(() => void remove(), result.error.code);
        return;
      }
      toast({ message: t("removed", { name: isolate(item.name) }), tone: "success" });
      onClose();
    } catch {
      notSaved(() => void remove());
    } finally {
      setRemoving(false);
    }
  }

  return (
    <BottomSheet
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      title={t("edit", { name: isolate(item.name) })}
      closeLabel={common("close")}
    >
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save(fields, "edit-regular").then((saved) => {
            if (!saved) return;
            toast({ message: t("itemSaved"), tone: "success" });
            onClose();
          });
        }}
      >
        <ItemFields
          idPrefix="edit-regular"
          fields={fields}
          onChange={(next) => {
            setFields(next);
            clearNameError();
          }}
          nameError={nameError}
          groupOptions={groupOptions}
        />
        <Button type="submit" loading={saving} disabled={saving || removing} fullWidth>
          {t("itemSave")}
        </Button>
        <Button
          variant="danger"
          icon={Trash2}
          loading={removing}
          disabled={saving || removing}
          onClick={() => void remove()}
          fullWidth
        >
          {t("remove")}
        </Button>
      </form>
    </BottomSheet>
  );
}
