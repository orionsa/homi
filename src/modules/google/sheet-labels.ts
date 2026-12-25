import { createTranslator } from "next-intl";

import { formatMonth } from "@/lib/format";
import type { Month } from "@/lib/months";
import type { Language } from "@/modules/identity";

import en from "../../../messages/en.json";
import he from "../../../messages/he.json";
import type { SheetLabels } from "./rules/workbook";

/**
 * The spreadsheet's words in one language (spec 011, AC-2.8): its own
 * (messages/*.json "sheets"), and the same words Homi's money screens use
 * for categories, payment methods and a bill's status.
 */
export function sheetLabels(language: Language): SheetLabels {
  const t = createTranslator({ locale: language, messages: language === "he" ? he : en });
  return {
    name: (house) => t("sheets.name", { house }),
    month: (month: Month) => formatMonth(month, language),
    about: {
      title: t("sheets.about.title"),
      madeByHomi: t("sheets.about.madeByHomi"),
      house: t("sheets.about.house"),
      madeBy: t("sheets.about.madeBy"),
      lastUpdated: t("sheets.about.lastUpdated"),
      note: t("sheets.about.note"),
      keepUpToDate: t("sheets.about.keepUpToDate"),
      on: t("sheets.about.on"),
      off: t("sheets.about.off"),
    },
    overview: {
      title: t("sheets.overview.title"),
      month: t("sheets.overview.month"),
      total: t("sheets.overview.total"),
    },
    columns: {
      date: t("sheets.columns.date"),
      description: t("sheets.columns.description"),
      mustOrNice: t("sheets.columns.mustOrNice"),
      paid: t("sheets.columns.paid"),
      refunded: t("sheets.columns.refunded"),
      finalCost: t("sheets.columns.finalCost"),
      paidBy: t("sheets.columns.paidBy"),
      paymentMethod: t("sheets.columns.paymentMethod"),
      store: t("sheets.columns.store"),
      tags: t("sheets.columns.tags"),
      status: t("sheets.columns.status"),
      member: t("sheets.columns.member"),
      amount: t("sheets.columns.amount"),
    },
    category: ({ name, defaultKey }) =>
      name ?? (defaultKey === null ? "" : t(`financeCategories.${defaultKey}`)),
    categoryTotal: (category) => t("sheets.categoryTotal", { category }),
    budget: t("sheets.budget"),
    income: t("sheets.income"),
    totalIncome: t("sheets.totalIncome"),
    expenses: t("sheets.expenses"),
    left: t("sheets.left"),
    notYetReal: t("sheets.notYetReal"),
    must: t("money.status.must"),
    niceToHave: t("money.status.niceToHave"),
    budgetAll: t("sheets.budgetAll"),
    status: {
      real: t("sheets.real"),
      expected: t("money.status.expected"),
      estimate: t("money.status.estimate"),
    },
    method: (method) => t(`money.paymentMethods.${method}`),
    formerMember: (name) => t("sheets.formerMember", { name }),
    deletedMember: t("sheets.deletedMember"),
    household: t("money.income.household"),
  };
}
