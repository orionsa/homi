import postgres from "postgres";

import { seedMoneyId } from "../../../scripts/seed-money.ts";
import {
  addDefaultCategories,
  houseOfTwo,
  seedMoneyIn,
  type E2eHouse,
  type E2eNewcomer,
} from "../fixtures";
import { addMonths, thisMonth } from "../money-dates";

// Spec 006, T007: every money screen of a house with the seeded month of
// example money (scripts/seed-money.ts), for the frame's money tests.

export type MoneySection = "month" | "bills" | "income" | "tags" | "settings";

export type MoneyScreen = {
  path: string;
  section: MoneySection;
  /** A form screen: at most 640 px wide (AC-2.5). */
  form: boolean;
};

/** Money's sections in the section bar's order, as each language names them (AC-5.1). */
export const SECTION_NAMES: Record<"he" | "en", Record<MoneySection, string>> = {
  he: {
    month: "חודש",
    bills: "תשלומים קבועים",
    income: "הכנסות",
    tags: "תגיות",
    settings: "הגדרות כסף",
  },
  en: {
    month: "Month",
    bills: "Recurring bills",
    income: "Income",
    tags: "Tags",
    settings: "Money settings",
  },
};

/** A house of two with the default categories, the seeded money and a store. */
export async function moneyHouse(
  name: string,
  admin: E2eNewcomer,
  adult: E2eNewcomer,
  language: "he" | "en",
): Promise<E2eHouse> {
  const house = await houseOfTwo(name, admin, adult, language);
  await addDefaultCategories(house.houseId);
  await seedMoneyIn(house);
  // A store, so "Stores" has a row.
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    await sql`insert into finance.stores (house_id, name) values (${house.houseId}, 'Corner shop')`;
  } finally {
    await sql.end();
  }
  return house;
}

async function aCategoryOf(houseId: string): Promise<string> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ id: string }[]>`
      select id from finance.categories
      where house_id = ${houseId} and default_key = 'supermarket'`;
    return row!.id;
  } finally {
    await sql.end();
  }
}

/** Every money screen of a seeded house, with its section. */
export async function moneyScreensOf(house: E2eHouse): Promise<MoneyScreen[]> {
  const id = (name: string) => seedMoneyId(house.houseId, name);
  const lastMonth = addMonths(thisMonth(), -1);
  const screen = (path: string, section: MoneySection, form = false) => ({
    path,
    section,
    form,
  });
  return [
    screen("/money", "month"),
    screen("/money/expenses/new", "month", true),
    screen(`/money/expenses/${id("expense-t-super")}`, "month", true),
    screen(`/money/expenses/${id("expense-l-flight")}/refund`, "month", true),
    screen(`/money/refunds/${id("refund-flight")}`, "month", true),
    screen("/money/bills", "bills"),
    screen("/money/bills/new", "bills", true),
    screen(`/money/bills/${id("bill-mortgage")}`, "bills", true),
    screen(`/money/bills/${id("bill-mortgage")}/${lastMonth}`, "bills", true),
    screen("/money/income", "income"),
    screen("/money/income/new", "income", true),
    screen(`/money/income/entries/${id("income-admin-t")}`, "income", true),
    screen(`/money/income/recurring/${id("income-admin")}`, "income", true),
    screen("/money/tags", "tags"),
    screen(`/money/tags/${id("tag-greece")}`, "tags"),
    screen("/money/settings", "settings"),
    screen("/money/settings/categories", "settings"),
    screen(`/money/settings/categories/${await aCategoryOf(house.houseId)}`, "settings", true),
    screen("/money/settings/stores", "settings"),
    screen("/money/settings/deleted", "settings"),
    // Spec 009 (T006): Budgets keeps the settings screens' width.
    screen("/money/settings/budgets", "settings"),
  ];
}

/** The page of this month's seeded "Weekly shop", paid by the admin. */
export function seededExpensePath(house: E2eHouse): string {
  return `/money/expenses/${seedMoneyId(house.houseId, "expense-t-super")}`;
}
