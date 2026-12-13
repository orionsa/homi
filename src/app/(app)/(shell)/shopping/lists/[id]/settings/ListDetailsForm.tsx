"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";

import { Button, Input, Select, toast, type SelectOption } from "@/ui";

import { useNotSaved } from "../not-saved";
import { updateListAction } from "./actions";

/**
 * A recurring list's name and money category (spec 005, AC-3.5). Supermarket's
 * name may be left empty: it then shows "Supermarket" in each person's
 * language. A new category applies to trips finished from now on.
 */
export function ListDetailsForm({
  listId,
  isMain,
  name: savedName,
  categoryId: savedCategoryId,
  categoryOptions,
}: {
  listId: string;
  isMain: boolean;
  name: string;
  categoryId: string;
  categoryOptions: SelectOption[];
}) {
  const t = useTranslations("shopping.listSettings");
  const errors = useTranslations("shoppingErrors");
  const notSaved = useNotSaved();
  const [name, setName] = useState(savedName);
  const [categoryId, setCategoryId] = useState(savedCategoryId);
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const result = await updateListAction(listId, { name, categoryId });
      if (result) {
        const code = result.error.code;
        if (code === "name-taken" || code === "invalid") setError(errors(code));
        else notSaved(() => void save(), code);
        return;
      }
      toast({ message: t("saved"), tone: "success" });
    } catch {
      notSaved(() => void save());
    } finally {
      setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isMain && name.trim() === "") {
      setError(errors("invalid"));
      document.getElementById("list-name")?.focus();
      return;
    }
    void save();
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Input
        id="list-name"
        label={t("name")}
        hint={isMain ? t("mainNameHint") : undefined}
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          setError(undefined);
        }}
        error={error}
        maxLength={40}
        required={!isMain}
      />
      <Select
        label={t("category")}
        hint={t("categoryHint")}
        options={categoryOptions}
        value={categoryId}
        onChange={(event) => setCategoryId(event.target.value)}
      />
      <div>
        <Button type="submit" loading={saving}>
          {t("save")}
        </Button>
      </div>
    </form>
  );
}
