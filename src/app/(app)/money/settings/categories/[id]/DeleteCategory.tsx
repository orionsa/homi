"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Select } from "@/ui";

import { UndoDelete } from "../../../UndoDelete";
import { deleteCategoryAction, restoreCategoryAction } from "../actions";

/**
 * "Delete category" (spec 003, AC-7.5). A category with expenses or bills
 * asks where to move them first; an empty one is deleted at once. Either
 * way "Undo" and "Deleted" bring it back.
 */
export function DeleteCategory({
  categoryId,
  inUse,
  others,
}: {
  categoryId: string;
  inUse: boolean;
  others: readonly { value: string; label: string }[];
}) {
  const t = useTranslations("money.categoriesPage");
  const [moveTo, setMoveTo] = useState(others[0]?.value ?? "");
  return (
    <div className="flex flex-col gap-4">
      {inUse ? (
        <Select
          label={t("moveTo")}
          options={others}
          value={moveTo}
          onChange={(event) => setMoveTo(event.target.value)}
        />
      ) : null}
      <UndoDelete
        remove={() => deleteCategoryAction(categoryId, inUse ? moveTo : "")}
        restore={() => restoreCategoryAction(categoryId)}
        to="/money/settings/categories"
        labels={{ button: t("delete"), deleted: t("deleted"), restored: t("restored") }}
      />
    </div>
  );
}
