"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";

import type { Month } from "@/lib/months";
import {
  daysIn,
  MAX_DESCRIPTION,
  type CategoryTarget,
  type Correction,
  type ImportRow,
} from "@/lib/sheet-import";
import {
  AmountInput,
  BottomSheet,
  Button,
  Input,
  SegmentedControl,
  Select,
  Text,
  type SelectOption,
} from "@/ui";

import type { ImportHouse, Matching } from "./import-matches";
import { useCategoryName } from "./match-parts";
import { RowSays } from "./RowSays";

type Props = {
  /** The row to correct, as it is now; null while the editor is closed. */
  row: ImportRow | null;
  month: Month;
  house: ImportHouse;
  matching: Matching;
  onSave: (row: ImportRow, values: Correction) => void;
  /** Offers leaving it out as well, for a row that's in the import. */
  onLeave?: ((row: ImportRow) => void) | undefined;
  onClose: () => void;
};

/**
 * Corrects one row before it's imported (spec 015, AC-3.10, AC-3.11). Nothing
 * is saved here and the sheet isn't touched: it changes only what Import will send.
 */
export function RowEditor({ row, onClose, ...rest }: Props) {
  const t = useTranslations("import");
  return (
    <BottomSheet
      open={row !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={row ? t("correctRow", { number: row.number }) : ""}
      closeLabel={t("close")}
    >
      {row ? <EditorForm key={row.key} row={row} {...rest} /> : null}
    </BottomSheet>
  );
}

function EditorForm({
  row,
  month,
  house,
  matching,
  onSave,
  onLeave,
}: Omit<Props, "row" | "onClose"> & { row: ImportRow }) {
  const t = useTranslations("import");
  const amountErrors = useTranslations("amountErrors");
  const nameOf = useCategoryName(house, matching);
  const isIncome = row.kind === "income";
  const [amount, setAmount] = useState(row.amount);
  const [day, setDay] = useState(row.day);
  const [category, setCategory] = useState<CategoryTarget | null>(row.category);
  const [isMust, setIsMust] = useState(row.isMust);
  const [memberId, setMemberId] = useState(row.memberId);
  const [description, setDescription] = useState(row.description);
  const [asked, setAsked] = useState(false);

  const categories: { option: SelectOption; target: CategoryTarget }[] = [
    ...house.categories.map(({ id }) => ({ id })),
    ...matching.newCategories.map(({ ref }) => ({ ref })),
  ].map((target) => ({
    target,
    option: { value: "id" in target ? target.id : target.ref, label: nameOf(target) },
  }));
  const chosen = category === null ? "" : "id" in category ? category.id : category.ref;

  function save(event: FormEvent) {
    event.preventDefault();
    setAsked(true);
    if (amount === null || day === null || (!isIncome && category === null)) return;
    onSave(row, {
      ...{ amount, day, category, isMust, memberId },
      description: description.trim(),
    });
  }

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 rounded-lg bg-muted p-3">
        <RowSays row={row} />
        <Text variant="caption" tone="muted">
          {t("sheetStays")}
        </Text>
      </div>
      <AmountInput
        label={t("roles.amount")}
        defaultValue={row.amount ?? undefined}
        errorMessage={(error) => amountErrors(error)}
        onValueChange={setAmount}
        required
        showError={asked}
      />
      {isIncome ? (
        <Select
          label={t("whoseIncome")}
          value={memberId ?? ""}
          options={[
            ...house.adults.map(({ id, name }) => ({ value: id, label: name })),
            { value: "", label: t("household") },
          ]}
          onChange={({ target }) => setMemberId(target.value || null)}
        />
      ) : (
        <>
          <Select
            label={t("day")}
            value={day === null ? "" : String(day)}
            error={asked && day === null ? t("chooseThis") : undefined}
            options={[
              ...(day === null ? [{ value: "", label: t("choosePlease") }] : []),
              ...Array.from({ length: daysIn(month) }, (_, index) => ({
                value: String(index + 1),
                label: String(index + 1),
              })),
            ]}
            onChange={({ target }) => setDay(Number(target.value) || null)}
          />
          <Select
            label={t("roles.category")}
            value={chosen}
            error={asked && category === null ? t("chooseThis") : undefined}
            options={[
              ...(category === null ? [{ value: "", label: t("choosePlease") }] : []),
              ...categories.map(({ option }) => option),
            ]}
            onChange={({ target }) =>
              setCategory(
                categories.find(({ option }) => option.value === target.value)?.target ?? null,
              )
            }
          />
          <SegmentedControl
            legend={t("mustTitle")}
            options={[
              { value: "must", label: t("must") },
              { value: "nice", label: t("niceToHave") },
            ]}
            value={isMust ? "must" : "nice"}
            onChange={(value) => setIsMust(value === "must")}
          />
        </>
      )}
      <Input
        label={t("description")}
        value={description}
        maxLength={MAX_DESCRIPTION}
        onChange={({ target }) => setDescription(target.value)}
      />
      <Button type="submit" fullWidth>
        {t("saveCorrection")}
      </Button>
      {onLeave ? (
        <Button variant="secondary" fullWidth onClick={() => onLeave(row)}>
          {t("leaveOut")}
        </Button>
      ) : null}
    </form>
  );
}
