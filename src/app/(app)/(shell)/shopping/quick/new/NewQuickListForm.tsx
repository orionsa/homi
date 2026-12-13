"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Input } from "@/ui";

import { useNotSaved } from "../../lists/[id]/not-saved";
import { createQuickListAction } from "./actions";

/**
 * A new quick list: an optional name (spec 005, AC-4.1). Saved, it opens
 * the list, to add its items.
 */
export function NewQuickListForm() {
  const t = useTranslations("shopping.quickNew");
  const errors = useTranslations("shoppingErrors");
  const router = useRouter();
  const notSaved = useNotSaved();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const result = await createQuickListAction({ name });
      if ("error" in result) {
        const code = result.error.code;
        // A name problem shows on the name; anything else as a message.
        if (code === "name-taken" || code === "invalid") {
          setError(errors(code));
          document.getElementById("quick-list-name")?.focus();
        } else notSaved(() => void save(), code);
        setSaving(false);
        return;
      }
      router.push(`/shopping/lists/${result.listId}`);
    } catch {
      notSaved(() => void save());
      setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!saving) void save();
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Input
        id="quick-list-name"
        label={t("name")}
        hint={t("nameHint")}
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          setError(undefined);
        }}
        error={error}
        maxLength={40}
      />
      <div>
        <Button type="submit" loading={saving}>
          {t("create")}
        </Button>
      </div>
    </form>
  );
}
