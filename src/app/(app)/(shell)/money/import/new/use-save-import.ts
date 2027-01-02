"use client";

import { useRef, useState } from "react";

import type { Month } from "@/lib/months";
import type { FinanceErrorCode, ImportResult } from "@/modules/finance";

import { importRowsAction, type ImportToSave } from "../actions";

export type SaveProblem = "offline" | "ended" | "otherFile";

export type Saving =
  /** Nothing was sent, or what was sent wasn't saved. */
  | {
      phase: "open";
      problem?: SaveProblem;
      refusal?: { error: FinanceErrorCode; categoryIds: string[] };
    }
  | { phase: "sending"; sent: ImportToSave; again: SaveProblem | null }
  /** Sent, and no answer came: it may have been saved. Only the same import can be sent again. */
  | { phase: "unknown"; sent: ImportToSave; problem: SaveProblem }
  | { phase: "done"; month: Month; result: ImportResult };

/**
 * Sends the import, once (spec 015, AC-1.9; research R6). When the answer gets
 * lost nobody knows whether it was saved, so what was sent is kept as it was:
 * trying again with the same id either saves it or finds it already saved.
 */
export function useSaveImport() {
  const [saving, setSaving] = useState<Saving>({ phase: "open" });
  const busy = useRef(false);

  async function send(sent: ImportToSave) {
    // A second tap before the screen has changed does nothing.
    if (busy.current) return;
    busy.current = true;
    const again = saving.phase === "unknown" ? saving.problem : null;
    setSaving({ phase: "sending", sent, again });
    const answer = await importRowsAction(sent).catch(() => null);
    busy.current = false;
    if (answer === null) setSaving({ phase: "unknown", sent, problem: "offline" });
    else if (answer.ok) setSaving({ phase: "done", month: sent.month, result: answer.result });
    else if ("error" in answer) setSaving({ phase: "open", refusal: answer });
    else if (again) setSaving({ phase: "unknown", sent, problem: answer.problem });
    else setSaving({ phase: "open", problem: answer.problem });
  }

  /** What was sent without an answer, if that's where it stands, also while it's sent again. */
  const unanswered =
    saving.phase === "unknown"
      ? { sent: saving.sent, problem: saving.problem }
      : saving.phase === "sending" && saving.again
        ? { sent: saving.sent, problem: saving.again }
        : null;
  return { saving, unanswered, send };
}
