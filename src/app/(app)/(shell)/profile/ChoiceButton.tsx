"use client";

import { useFormStatus } from "react-dom";

import { Chip, Spinner } from "@/ui";

/**
 * One chip in a profile choice row (language, theme): a submit button of the
 * row's form. While the form saves (spec 006, AC-3.1), every chip in the row
 * is disabled so a second press does nothing, and the pressed one shows the
 * spinner.
 */
export function ChoiceButton({
  name,
  value,
  label,
  selected,
}: {
  name: string;
  value: string;
  label: string;
  selected: boolean;
}) {
  const { pending, data } = useFormStatus();
  const pressed = pending && data?.get(name) === value;
  return (
    <button
      type="submit"
      name={name}
      value={value}
      aria-pressed={selected}
      aria-busy={pressed || undefined}
      disabled={pending}
      className="inline-flex min-h-11 items-center gap-1 rounded-full disabled:cursor-wait"
    >
      <Chip selected={selected || pressed}>{label}</Chip>
      {pressed ? <Spinner /> : null}
    </button>
  );
}
