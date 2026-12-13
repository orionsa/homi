"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";

import { Select, type SelectOption } from "@/ui";

/** History's list filter (spec 005, AC-5.4): choosing a list shows only its trips. */
export function HistoryFilter({ value, options }: { value: string; options: SelectOption[] }) {
  const h = useTranslations("shopping.history");
  const router = useRouter();
  return (
    <Select
      id="history-list"
      label={h("filter")}
      options={options}
      value={value}
      onChange={(event) =>
        router.push(
          event.target.value === ""
            ? "/shopping/history"
            : `/shopping/history?list=${encodeURIComponent(event.target.value)}`,
        )
      }
    />
  );
}
