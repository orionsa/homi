"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button, toast } from "@/ui";

import { answerTaskAction } from "./actions";
import { DeclineSheet } from "./DeclineSheet";
import { TaskErrorText, type PeopleNames } from "./TaskError";
import type { TaskFormError } from "./tasks-server";

/**
 * Accept and Decline on a task waiting for the person's answer (spec 007,
 * AC-2.2–2.4): on its row in "Waiting for my answer" and on its page.
 * Decline asks for an optional reason first. If the task changed meanwhile
 * (taken back, reassigned), the person is told and the screen refreshes.
 */
export function AnswerButtons({ taskId, people }: { taskId: string; people: PeopleNames }) {
  const t = useTranslations("tasks.answer");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [running, setRunning] = useState<"accept" | "decline" | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [error, setError] = useState<TaskFormError | null>(null);

  function answer(kind: "accept" | "decline", reason?: string) {
    setRunning(kind);
    startTransition(async () => {
      const result = await answerTaskAction(taskId, kind, reason);
      setError(result?.error ?? null);
      setSheetOpen(false);
      if (!result)
        toast({ message: t(kind === "accept" ? "accepted" : "declined"), tone: "success" });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-2 look:*:flex-1">
        <Button
          size="sm"
          loading={pending && running === "accept"}
          onClick={() => answer("accept")}
        >
          {t("accept")}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setSheetOpen(true)}>
          {t("decline")}
        </Button>
      </div>
      <TaskErrorText error={error} people={people} />
      <DeclineSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        pending={pending && running === "decline"}
        onDecline={(reason) => answer("decline", reason)}
      />
    </div>
  );
}
