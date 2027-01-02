"use client";

import { useTranslations } from "next-intl";

import { isolate } from "@/lib/format";
import { Card, Input, Select, Text } from "@/ui";

import {
  addCategory,
  matchCategory,
  MAX_CATEGORY_NAME,
  renameCategory,
  type CategoryMatch,
} from "./import-matches";
import { useCategoryName, useRowsAndSum, type MatchProps } from "./match-parts";

/** The values of the choices that aren't a category; an id or a ref never looks like them. */
const SKIP = "skip";
const NEW = "new";

/**
 * Every old category name with its rows and money, and its category in Homi
 * (spec 015, AC-2.1 to AC-2.4). Only an equal name, or one
 * from an earlier import, is matched already.
 */
export function CategoryMatches({ answers, onChange, house, matching, showErrors }: MatchProps) {
  const t = useTranslations("import");
  const rowsAndSum = useRowsAndSum();
  const nameOf = useCategoryName(house, matching);
  const { categories, newCategories, nameProblems, canAdd } = matching;

  const options = (old: CategoryMatch) => [
    ...(old.to === null ? [{ value: "", label: t("choosePlease") }] : []),
    { value: SKIP, label: t("dontImport") },
    ...house.categories.map(({ id }) => ({ value: id, label: nameOf({ id }) })),
    ...newCategories.map(({ ref }) => ({ value: ref, label: nameOf({ ref }) })),
    ...(canAdd ? [{ value: NEW, label: t("newCategory") }] : []),
  ];

  function choose(old: CategoryMatch, value: string) {
    if (value === "") return;
    if (value === NEW) return onChange(addCategory(answers, old, crypto.randomUUID()));
    const isNew = newCategories.some(({ ref }) => ref === value);
    onChange(
      matchCategory(
        answers,
        old.key,
        value === SKIP ? SKIP : isNew ? { ref: value } : { id: value },
      ),
    );
  }

  /** The new category an old name goes to, at the first name that goes to it. */
  const namedHere = (old: CategoryMatch) =>
    newCategories.find(
      ({ ref }) => categories.find(({ to }) => valueOf(to) === ref)?.key === old.key,
    );

  return (
    <Card as="section" labelledBy="import-categories">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <Text variant="subtitle" as="h3" id="import-categories">
            {t("categoriesTitle")}
          </Text>
          <Text tone="muted">{t("categoriesText")}</Text>
          {canAdd ? null : <Text>{t("categoriesFull")}</Text>}
        </div>
        <ul className="flex flex-col gap-4">
          {categories.map((old) => {
            const made = namedHere(old);
            const problem = made && nameProblems.get(made.ref);
            return (
              <li key={old.key} className="flex flex-col gap-2">
                <Select
                  label={old.key === "" ? t("noCategory") : isolate(old.name)}
                  hint={
                    old.source === "equal"
                      ? t("matchedByName", { rows: rowsAndSum(old) })
                      : old.source === "remembered"
                        ? t("asLastTime", { rows: rowsAndSum(old) })
                        : rowsAndSum(old)
                  }
                  error={showErrors && old.to === null ? t("chooseThis") : undefined}
                  value={valueOf(old.to)}
                  options={options(old)}
                  onChange={({ target }) => choose(old, target.value)}
                />
                {made ? (
                  <div className="ms-4">
                    <Input
                      label={t("newCategoryName")}
                      value={made.name}
                      maxLength={MAX_CATEGORY_NAME}
                      error={problem ? t(`nameProblems.${problem}`) : undefined}
                      onChange={({ target }) =>
                        onChange(renameCategory(answers, made.ref, target.value))
                      }
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    </Card>
  );
}

const valueOf = (to: CategoryMatch["to"]): string =>
  to === null ? "" : to === "skip" ? SKIP : "ref" in to ? to.ref : to.id;
