"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button, Select, type SelectOption, Text, X } from "@/ui";

/** The filters as the address has them (`?assignee=&for=&status=&type=`). */
export type TaskFilterValues = {
  assignee?: string;
  for?: string;
  status?: string;
  type?: string;
};

const FILTER_KEYS = ["assignee", "for", "status", "type"] as const;

/**
 * The filters of "All tasks" and "Done" (spec 007, AC-4.3; research R6):
 * who does it, for whom, status and type. Choosing one shows the list
 * straight away, with no "Show" button, as shopping's history does; the hint
 * says so first (WCAG 3.2.2). They combine, live in the address so Back and a
 * shared link keep them, and "Clear filters" removes them all in one tap.
 */
export function TaskFilters({
  view,
  values,
  assignees,
  members,
  statuses,
}: {
  view: "all" | "done";
  values: TaskFilterValues;
  /** The adults, who can do a task. */
  assignees: SelectOption[];
  /** Everyone in the house, kids included. */
  members: SelectOption[];
  /** The statuses this tab holds. */
  statuses: SelectOption[];
}) {
  const t = useTranslations("tasks.filters");
  const types = useTranslations("tasks.type");
  const router = useRouter();
  const base = `/tasks?view=${view}`;

  function choose(key: (typeof FILTER_KEYS)[number], value: string) {
    const next = new URLSearchParams({ view });
    for (const each of FILTER_KEYS) {
      const chosen = each === key ? value : values[each];
      if (chosen) next.set(each, chosen);
    }
    router.push(`/tasks?${next}`);
  }

  const filtered = FILTER_KEYS.some((key) => values[key]);
  const select = (
    key: (typeof FILTER_KEYS)[number],
    label: string,
    any: string,
    options: SelectOption[],
  ) => (
    <Select
      id={`task-filter-${key}`}
      label={label}
      options={[{ value: "", label: any }, ...options]}
      defaultValue={values[key] ?? ""}
      onChange={(event) => choose(key, event.target.value)}
    />
  );

  return (
    <section aria-label={t("label")} className="flex flex-col gap-3">
      <Text tone="muted" variant="caption">
        {t("hint")}
      </Text>
      <div className="grid grid-cols-2 gap-3">
        {select("assignee", t("assignee"), t("any"), assignees)}
        {select("for", t("for"), t("any"), members)}
        {select("status", t("status"), t("anyStatus"), statuses)}
        {select("type", t("type"), t("anyType"), [
          { value: "todo", label: types("todo") },
          { value: "appointment", label: types("appointment") },
        ])}
      </div>
      {filtered ? (
        <div>
          <Button href={base} variant="ghost" size="sm" icon={X}>
            {t("clear")}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
