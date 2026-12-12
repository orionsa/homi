/**
 * The common bills "Money basics" offers, with their suggested settings
 * (spec 003, Assumptions): mortgage or rent monthly, fixed, Housing; city
 * tax every 2 months, fixed, Housing, counted in the month paid; electricity
 * and water every 2 months, variable, Bills, spread over the months before;
 * internet monthly, fixed, Bills; home insurance monthly, fixed, Housing.
 */
export const COMMON_BILLS = [
  {
    key: "mortgage",
    frequency: "monthly",
    isFixed: true,
    category: "housing",
    counting: "paid_month",
  },
  {
    key: "city_tax",
    frequency: "bimonthly",
    isFixed: true,
    category: "housing",
    counting: "paid_month",
  },
  {
    key: "electricity",
    frequency: "bimonthly",
    isFixed: false,
    category: "bills",
    counting: "spread",
  },
  { key: "water", frequency: "bimonthly", isFixed: false, category: "bills", counting: "spread" },
  {
    key: "internet",
    frequency: "monthly",
    isFixed: true,
    category: "bills",
    counting: "paid_month",
  },
  {
    key: "home_insurance",
    frequency: "monthly",
    isFixed: true,
    category: "housing",
    counting: "paid_month",
  },
] as const;

export type CommonBillKey = (typeof COMMON_BILLS)[number]["key"];
