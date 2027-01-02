"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";

import { isolate } from "@/lib/format";
import { Card, Checkbox, Select, Text } from "@/ui";

import { matchIncome, type IncomeMatch } from "./import-matches";
import { useRowsAndSum, type MatchProps } from "./match-parts";

/**
 * The income tables' lines (spec 015, AC-4.1, AC-4.2). None is ticked until the
 * adult ticks it: an old summary often has balances and totals beside salaries.
 */
export function IncomeMatches(props: MatchProps) {
  const t = useTranslations("import");
  return (
    <Card as="section" labelledBy="import-income">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <Text variant="subtitle" as="h3" id="import-income">
            {t("incomeTitle")}
          </Text>
          <Text tone="muted">{t("incomeText")}</Text>
        </div>
        <ul className="flex flex-col gap-3">
          {props.matching.incomes.map((line) => (
            <IncomeLine key={line.key} line={line} {...props} />
          ))}
        </ul>
      </div>
    </Card>
  );
}

function IncomeLine({ line, answers, onChange, house }: MatchProps & { line: IncomeMatch }) {
  const t = useTranslations("import");
  const rowsAndSum = useRowsAndSum();
  const detailsId = useId();
  const name = line.key === "" ? t("noLabel") : line.name;
  return (
    <li className="flex flex-col gap-2">
      <div>
        <Checkbox
          label={name}
          userText
          describedBy={detailsId}
          checked={line.to !== null}
          onCheckedChange={(ticked) =>
            onChange(matchIncome(answers, line.key, ticked ? { memberId: house.me } : null))
          }
        />
        <div className="ms-8">
          <Text variant="caption" tone="muted" id={detailsId}>
            {line.remembered ? t("asLastTime", { rows: rowsAndSum(line) }) : rowsAndSum(line)}
          </Text>
        </div>
      </div>
      {line.to !== null ? (
        <div className="ms-8">
          <Select
            label={t("whose", { name: isolate(name) })}
            value={line.to.memberId ?? ""}
            options={[
              ...house.adults.map(({ id, name: adult }) => ({ value: id, label: adult })),
              { value: "", label: t("household") },
            ]}
            onChange={({ target }) =>
              onChange(matchIncome(answers, line.key, { memberId: target.value || null }))
            }
          />
        </div>
      ) : null}
    </li>
  );
}
