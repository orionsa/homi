/**
 * The month summary (spec 003, research R14; AC-2.1–2.5).
 *
 * Puts a month's numbers together: what was really spent, what recurring
 * bills are expected to cost, and the income.
 *
 * The rules, in plain words:
 *
 * - **Expenses** = what each expense finally cost in this month (its part
 *   minus its share of refunds), plus the parts of recurring bills that
 *   aren't confirmed yet: "expected" for fixed bills, "estimate" for variable
 *   ones.
 * - **What's left** = income minus expenses. It can be negative, and then
 *   it's shown with its minus sign, never hidden.
 * - The month **includes estimates** while any recurring bill in it isn't
 *   confirmed; the summary says how much of the expenses is expected and how
 *   much is estimated.
 * - **By category**: every category with spending, largest first; equal
 *   totals follow the house's own category order. They add up exactly to the
 *   expenses.
 * - **Must and nice-to-have** add up exactly to the expenses.
 *
 * Worked example: income ₪10,000.00; Supermarket ₪1,200.00 (must) and Food
 * out ₪300.00 (nice-to-have) really spent; the mortgage ₪4,000.00 expected;
 * electricity ₪420.00 estimated. Expenses ₪5,920.00, of which ₪4,000.00
 * expected and ₪420.00 estimated; what's left ₪4,080.00; must ₪5,620.00,
 * nice-to-have ₪300.00; by category Housing ₪4,000.00, Supermarket
 * ₪1,200.00, Bills ₪420.00, Food out ₪300.00.
 *
 * The real amounts are added up by the database (`sum` over whole agorot);
 * this function only adds whole numbers, so nothing can be lost to rounding.
 */

/** Real spending in the month: what expenses finally cost, by category and must. */
export type RealPart = { categoryId: string; isMust: boolean; amount: number };

/** A not-yet-confirmed recurring bill's part in the month. */
export type BillPart = {
  categoryId: string;
  isMust: boolean;
  amount: number;
  kind: "expected" | "estimate";
};

export type CategoryTotal = {
  categoryId: string;
  total: number;
  /** How much of `total` is expected or estimated, not yet real. */
  notYetReal: number;
};

export type MonthSummary = {
  income: number;
  expenses: number;
  /** Income minus expenses; negative when more went out than came in. */
  left: number;
  expected: number;
  estimated: number;
  /** True while any recurring bill in the month isn't confirmed (AC-2.3). */
  includesEstimates: boolean;
  /** Largest first; ties in the house's category order (AC-2.4). */
  categories: CategoryTotal[];
  must: number;
  niceToHave: number;
};

export function summarizeMonth(input: {
  real: readonly RealPart[];
  billParts: readonly BillPart[];
  income: number;
  /** The house's category ids, in its order, to break ties. */
  categoryOrder: readonly string[];
}): MonthSummary {
  const { real, billParts, income, categoryOrder } = input;
  assertAgorot(income, { atLeastZero: true });
  for (const part of [...real, ...billParts]) assertAgorot(part.amount, { atLeastZero: true });

  let expected = 0;
  let estimated = 0;
  let must = 0;
  let niceToHave = 0;
  const byCategory = new Map<string, CategoryTotal>();

  const add = (part: RealPart, notYetReal: boolean) => {
    if (part.isMust) must += part.amount;
    else niceToHave += part.amount;
    const category = byCategory.get(part.categoryId) ?? {
      categoryId: part.categoryId,
      total: 0,
      notYetReal: 0,
    };
    category.total += part.amount;
    if (notYetReal) category.notYetReal += part.amount;
    byCategory.set(part.categoryId, category);
  };

  for (const part of real) add(part, false);
  for (const part of billParts) {
    if (part.kind === "expected") expected += part.amount;
    else estimated += part.amount;
    add(part, true);
  }

  const expenses = must + niceToHave;
  const position = (id: string) => {
    const index = categoryOrder.indexOf(id);
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
  };
  const categories = [...byCategory.values()]
    .filter((category) => category.total > 0)
    .sort(
      (a, b) =>
        b.total - a.total ||
        position(a.categoryId) - position(b.categoryId) ||
        a.categoryId.localeCompare(b.categoryId),
    );

  return {
    income,
    expenses,
    left: income - expenses,
    expected,
    estimated,
    includesEstimates: billParts.length > 0,
    categories,
    must,
    niceToHave,
  };
}

function assertAgorot(value: number, options: { atLeastZero?: boolean } = {}): void {
  if (!Number.isSafeInteger(value) || (options.atLeastZero && value < 0)) {
    throw new RangeError("summarizeMonth expects whole numbers of agorot");
  }
}
