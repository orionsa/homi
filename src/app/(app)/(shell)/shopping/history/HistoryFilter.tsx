"use client";

import { useRouter } from "next/navigation";

import { Select, type SelectOption } from "@/ui";

/**
 * History's list filter (spec 005, AC-5.1): choosing a list shows its trips
 * straight away, with no "Show" button. The hint says so before anyone
 * chooses, so the change of screen isn't a surprise (WCAG 3.2.2).
 */
export function HistoryFilter({
  label,
  hint,
  options,
  value,
}: {
  label: string;
  hint: string;
  options: SelectOption[];
  value: string;
}) {
  const router = useRouter();
  return (
    <Select
      id="history-list"
      label={label}
      hint={hint}
      options={options}
      defaultValue={value}
      onChange={(event) => {
        const list = event.target.value;
        router.push(
          list ? `/shopping/history?${new URLSearchParams({ list })}` : "/shopping/history",
        );
      }}
    />
  );
}
