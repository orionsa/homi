"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button, Select, type SelectOption, Text, X } from "@/ui";

/** The filters as the address has them (`?member=&car=&type=`). */
export type DocumentFilterValues = { member?: string; car?: string; type?: string };

const FILTER_KEYS = ["member", "car", "type"] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

/** The address of the list with these filters. */
export function documentsHref(values: DocumentFilterValues): string {
  const query = new URLSearchParams();
  for (const key of FILTER_KEYS) {
    const value = values[key];
    if (value) query.set(key, value);
  }
  const text = query.toString();
  return text ? `/documents?${text}` : "/documents";
}

/**
 * The list's filters (spec 010, AC-3.3): by member, car and type. Only
 * filters that have something to choose are offered. Choosing one shows the
 * list straight away, as Tasks' filters do (the hint says so first, WCAG
 * 3.2.2). They combine, live in the address so Back and a shared link keep
 * them, and "Clear filters" removes them all in one tap.
 */
export function DocumentFilters({
  values,
  options,
}: {
  values: DocumentFilterValues;
  /** The choices each filter offers; an empty list leaves that filter out. */
  options: Record<FilterKey, SelectOption[]>;
}) {
  const t = useTranslations("documents.filters");
  const router = useRouter();
  const offered = FILTER_KEYS.filter((key) => options[key].length > 0 || values[key]);
  if (offered.length === 0) return null;
  const filtered = FILTER_KEYS.some((key) => values[key]);

  return (
    <section aria-label={t("label")} className="flex flex-col gap-3">
      <Text tone="muted" variant="caption">
        {t("hint")}
      </Text>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {offered.map((key) => (
          <Select
            // A new value from the address (Clear, Back) shows in a fresh field.
            key={`${key}-${values[key] ?? ""}`}
            id={`document-filter-${key}`}
            label={t(key)}
            options={[{ value: "", label: t("any") }, ...options[key]]}
            defaultValue={values[key] ?? ""}
            onChange={(event) =>
              router.push(documentsHref({ ...values, [key]: event.target.value }))
            }
          />
        ))}
      </div>
      {filtered ? (
        <div>
          <Button href="/documents" variant="ghost" size="sm" icon={X}>
            {t("clear")}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
