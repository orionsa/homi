"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import type { SeriesScope, TaskButton, TaskStatus } from "@/modules/tasks";
import { Button, Pencil, toast, Trash2 } from "@/ui";

import {
  cancelTaskAction,
  deleteTaskAction,
  markDoneAction,
  restoreTaskAction,
  undoDoneAction,
  type TaskActionResult,
} from "./actions";
import { CostDialog } from "./[id]/CostDialog";
import { RenewedDialog } from "./[id]/RenewedDialog";
import { TakeButton } from "./TakeButton";
import { AnswerButtons } from "./AnswerButtons";
import { ScopeDialog } from "./ScopeDialog";
import { TaskErrorText, type PeopleNames } from "./TaskError";
import type { TaskFormError } from "./tasks-server";
import { useTaskUndoToast } from "./useTaskUndoToast";

/**
 * A task's buttons (spec 007; contracts/routes.md `/tasks/[id]`): the ones
 * its status allows the person (AC-1.3, AC-1.6–1.8; Accept and Decline only
 * for the adult it waits for, AC-2.7), then Edit and Delete.
 * Each sends the status the person saw; if the task changed meanwhile, they
 * are told and the page shows it as it is now (research R3). Delete goes
 * back to the list and offers "Undo" (AC-1.10). After "Mark done"
 * succeeds, "Did this cost anything?" when `askCost` (spec 007, AC-8.1).
 * Deleting an occurrence of a repeating task asks "Just this one" or "From
 * now on" first (AC-9.7).
 *
 * A renewal task (spec 010, AC-5.1, AC-5.2): after "Mark done", "Renewed
 * until?" comes first, then "Did this cost anything?" when `askCost` (the
 * page leaves it out for a document with a live bill).
 */
export function TaskButtons({
  taskId,
  status,
  buttons,
  editHref,
  people,
  askCost = false,
  repeating = false,
  renewalDocumentId,
}: {
  taskId: string;
  status: TaskStatus;
  buttons: readonly TaskButton[];
  editHref: string;
  /** Names by member id, to say who changed the task meanwhile. */
  people: PeopleNames;
  /** Ask "Did this cost anything?" after "Mark done": only while `finance` is released (AC-8.5). */
  askCost?: boolean;
  /** An occurrence of a repeating task. */
  repeating?: boolean;
  /** A renewal task's document, while documents are released: asks "Renewed until?" (spec 010, AC-5.1). */
  renewalDocumentId?: string;
}) {
  const t = useTranslations("tasks.actions");
  const router = useRouter();
  const showUndo = useTaskUndoToast();
  const [pending, startTransition] = useTransition();
  const [running, setRunning] = useState<string | null>(null);
  const [error, setError] = useState<TaskFormError | null>(null);
  const [costOpen, setCostOpen] = useState(false);
  const [renewedOpen, setRenewedOpen] = useState(false);
  // Whether to ask about the cost once "Renewed until?" closes, decided when
  // "Mark done" was pressed: saving a date can change what the page passes.
  const [costAfterRenewal, setCostAfterRenewal] = useState(false);
  const [askScope, setAskScope] = useState(false);

  function run(
    name: string,
    step: () => Promise<TaskActionResult>,
    done: string,
    afterwards?: () => void,
  ) {
    setRunning(name);
    startTransition(async () => {
      const result = await step();
      setError(result?.error ?? null);
      if (!result) {
        toast({ message: done, tone: "success" });
        afterwards?.();
      }
      router.refresh();
    });
  }

  function remove(scope?: SeriesScope) {
    setRunning("delete");
    startTransition(async () => {
      const result = await deleteTaskAction(taskId, scope);
      if (result) {
        setError(result.error);
        return;
      }
      showUndo(t("deleted"), () => restoreTaskAction(taskId), t("restored"));
      router.push("/tasks");
    });
  }

  const busy = (name: string) => pending && running === name;
  return (
    <div className="flex flex-col gap-3">
      <TaskErrorText error={error} people={people} />
      {askCost ? <CostDialog taskId={taskId} open={costOpen} onOpenChange={setCostOpen} /> : null}
      {renewalDocumentId ? (
        <RenewedDialog
          documentId={renewalDocumentId}
          open={renewedOpen}
          onOpenChange={setRenewedOpen}
          onDone={() => {
            if (costAfterRenewal) setCostOpen(true);
          }}
        />
      ) : null}
      {buttons.includes("accept") ? <AnswerButtons taskId={taskId} people={people} /> : null}
      <div className="flex flex-wrap gap-2">
        {buttons.includes("take") ? <TakeButton taskId={taskId} people={people} /> : null}
        {buttons.includes("markDone") ? (
          <Button
            loading={busy("markDone")}
            onClick={() =>
              run(
                "markDone",
                () => markDoneAction(taskId, status),
                t("markedDone"),
                renewalDocumentId
                  ? () => {
                      setCostAfterRenewal(askCost);
                      setRenewedOpen(true);
                    }
                  : askCost
                    ? () => setCostOpen(true)
                    : undefined,
              )
            }
          >
            {t("markDone")}
          </Button>
        ) : null}
        {buttons.includes("undoDone") ? (
          <Button
            variant="secondary"
            loading={busy("undoDone")}
            onClick={() => run("undoDone", () => undoDoneAction(taskId), t("undone"))}
          >
            {t("undoDone")}
          </Button>
        ) : null}
        {buttons.includes("cancel") ? (
          <Button
            variant="secondary"
            loading={busy("cancel")}
            onClick={() => run("cancel", () => cancelTaskAction(taskId, status), t("cancelled"))}
          >
            {t("cancel")}
          </Button>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" icon={Pencil} href={editHref}>
          {t("edit")}
        </Button>
        <Button
          variant="danger"
          icon={Trash2}
          loading={busy("delete")}
          onClick={() => (repeating ? setAskScope(true) : remove())}
        >
          {t("delete")}
        </Button>
      </div>
      {repeating ? (
        <ScopeDialog
          open={askScope}
          onOpenChange={setAskScope}
          purpose="delete"
          onChoose={(scope) => {
            setAskScope(false);
            remove(scope);
          }}
        />
      ) : null}
    </div>
  );
}
