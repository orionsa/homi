"use client";

import { useTranslations } from "next-intl";
import { useTransition } from "react";

import { ChevronDown, ChevronUp, IconButton } from "@/ui";

import { useNotSaved } from "../lists/[id]/not-saved";
import { moveListAction } from "./actions";

/** A list's move up and move down in Shopping settings (spec 005, AC-3.5). */
export function ListOrderButtons({
  listId,
  name,
  first,
  last,
}: {
  listId: string;
  name: string;
  first: boolean;
  last: boolean;
}) {
  const t = useTranslations("shopping.settings");
  const notSaved = useNotSaved();
  const [pending, startTransition] = useTransition();
  const move = (by: -1 | 1) =>
    startTransition(async () => {
      try {
        const result = await moveListAction(listId, by);
        if (result) notSaved(() => move(by), result.error.code);
      } catch {
        notSaved(() => move(by));
      }
    });
  return (
    <div className="flex shrink-0 items-center gap-1">
      <IconButton
        icon={ChevronUp}
        label={t("moveUp", { name })}
        variant="ghost"
        disabled={first || pending}
        onClick={() => move(-1)}
      />
      <IconButton
        icon={ChevronDown}
        label={t("moveDown", { name })}
        variant="ghost"
        disabled={last || pending}
        onClick={() => move(1)}
      />
    </div>
  );
}
