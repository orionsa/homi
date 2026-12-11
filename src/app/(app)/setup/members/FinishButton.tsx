"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

import { Button } from "@/ui";

/**
 * The members step's "done" button: a submit button of its form that shows
 * the spinner and can't be pressed twice while the step is saved (spec 006,
 * AC-3.1).
 */
export function FinishButton({ children }: { children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" loading={pending} fullWidth>
      {children}
    </Button>
  );
}
