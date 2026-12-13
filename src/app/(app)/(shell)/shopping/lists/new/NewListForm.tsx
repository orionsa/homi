"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { isolate } from "@/lib/format";
import { Button, Input, Select, toast, type SelectOption } from "@/ui";

import { useNotSaved } from "../[id]/not-saved";
import { createListAction } from "./actions";

/**
 * A new recurring list: its name and money category (spec 005, AC-3.4).
 * Saved, it opens the list's settings, to add its regular items.
 */
export function NewListForm({
  categoryOptions,
  defaultCategoryId,
}: {
  categoryOptions: SelectOption[];
  defaultCategoryId: string;
}) {
  const t = useTranslations("shopping.newList");
  const errors = useTranslations("shoppingErrors");
  const router = useRouter();
  const notSaved = useNotSaved();
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState(defaultCategoryId);
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const result = await createListAction({ name, categoryId });
      if ("error" in result) {
        const code = result.error.code;
        // A name problem shows on the name; anything else as a message.
        if (code === "name-taken" || code === "invalid") setError(errors(code));
        else notSaved(() => void save(), code);
        setSaving(false);
        return;
      }
      toast({ message: t("created", { name: isolate(name.trim()) }), tone: "success" });
      router.push(`/shopping/lists/${result.listId}/settings`);
    } catch {
      notSaved(() => void save());
      setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (name.trim() === "") {
      setError(errors("invalid"));
      document.getElementById("new-list-name")?.focus();
      return;
    }
    void save();
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Input
        id="new-list-name"
        label={t("name")}
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          setError(undefined);
        }}
        error={error}
        maxLength={40}
        required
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
          {t("create")}
        </Button>
      </div>
    </form>
  );
}
