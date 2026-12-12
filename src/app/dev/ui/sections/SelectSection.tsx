"use client";

import { useTranslations } from "next-intl";

import { Select } from "@/ui";

import { GallerySection, GalleryRow } from "./GallerySection";

/** Select (spec 003, T009): a payment method chosen, with an error, and disabled. */
export function SelectSection() {
  const t = useTranslations("gallery");
  const money = useTranslations("money");
  const methods = (["none", "credit_card", "cash", "bank_transfer", "other"] as const).map(
    (method) => ({
      value: method === "none" ? "" : method,
      label: money(`paymentMethods.${method}`),
    }),
  );
  return (
    <GallerySection code="Select" name={t("components.select")}>
      <GalleryRow label={t("rows.selectStates")}>
        <div className="flex w-full flex-col gap-4">
          <Select label={money("expense.paymentMethod")} options={methods} defaultValue="cash" />
          <Select
            label={money("expense.paidBy")}
            options={methods}
            error={money("expense.chooseCategory")}
          />
          <Select label={money("expense.paymentMethod")} options={methods} disabled />
        </div>
      </GalleryRow>
    </GallerySection>
  );
}
