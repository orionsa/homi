"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { ChevronDown, ChevronUp, Eye, EyeOff, IconButton, toast } from "@/ui";

import { moveCategoryAction, setCategoryHiddenAction } from "./actions";

/** One category's move up, move down, hide or show (spec 003, AC-7.3, AC-7.4). */
export function CategoryRowActions({
  categoryId,
  name,
  hidden,
  first,
  last,
}: {
  categoryId: string;
  name: string;
  hidden: boolean;
  first: boolean;
  last: boolean;
}) {
  const t = useTranslations("money.categoriesPage");
  const errors = useTranslations("financeErrors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const run = (step: () => Promise<{ error: { code: Parameters<typeof errors>[0] } } | null>) =>
    startTransition(async () => {
      const result = await step();
      if (result) toast({ message: errors(result.error.code, { remaining: "" }), tone: "danger" });
      else router.refresh();
    });
  return (
    <div className="flex shrink-0 items-center gap-1">
      <IconButton
        icon={ChevronUp}
        label={t("moveUp", { name })}
        variant="ghost"
        disabled={first || pending}
        onClick={() => run(() => moveCategoryAction(categoryId, -1))}
      />
      <IconButton
        icon={ChevronDown}
        label={t("moveDown", { name })}
        variant="ghost"
        disabled={last || pending}
        onClick={() => run(() => moveCategoryAction(categoryId, 1))}
      />
      {/* An eye: crossed out to hide, open to show again; the full words are its name. */}
      <IconButton
        icon={hidden ? Eye : EyeOff}
        label={hidden ? t("show", { name }) : t("hide", { name })}
        variant="ghost"
        disabled={pending}
        onClick={() => run(() => setCategoryHiddenAction(categoryId, !hidden))}
      />
    </div>
  );
}
