"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";

import { Dialog } from "@/ui";

/**
 * "Did this cost anything?" after a task is marked done (spec 007, AC-8.1,
 * AC-8.2; research R9). "Yes" opens money's own new-expense form,
 * prefilled from the task, and comes back to the task after saving. "No"
 * (or Escape) just closes it: nothing is created. The task page shows it
 * only while `finance` is released (AC-8.5).
 */
export function CostDialog({
  taskId,
  open,
  onOpenChange,
}: {
  taskId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("tasks.cost");
  const router = useRouter();
  const query = new URLSearchParams({ task: taskId, back: `/tasks/${taskId}` });
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("question")}
      confirmLabel={t("yes")}
      cancelLabel={t("no")}
      onConfirm={() => router.push(`/money/expenses/new?${query.toString()}`)}
    />
  );
}
