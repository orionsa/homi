// The finance module: the house's money (spec 003, contracts/finance-module.md).
// Other code imports only from here ("@/modules/finance").
export {
  billPeriods,
  coveredMonths,
  FREQUENCY_MONTHS,
  type Bill,
  type BillPeriod,
  type BillVersion,
  type Counting,
  type Frequency,
  type PaymentMethod,
  type SpreadSide,
  type StoredPeriod,
} from "./arithmetic/billPeriods";
export { billsByCategory, type BillCategoryTotal } from "./arithmetic/billsByCategory";
export { refundShares } from "./arithmetic/refundShares";
export { splitOverMonths } from "./arithmetic/splitOverMonths";
export {
  summarizeMonth,
  type BillPart,
  type CategoryTotal,
  type MonthSummary,
  type RealPart,
} from "./arithmetic/summarizeMonth";
export {
  createCategory,
  deleteCategory,
  isCategoryInUse,
  reorderCategories,
  restoreCategory,
  setCategoryHidden,
  updateCategory,
} from "./commands/categories";
export { confirmBillPeriod, type ConfirmResult } from "./commands/confirmBillPeriod";
export { createBill } from "./commands/createBill";
export { confirmPastBillPeriods } from "./commands/confirmPastBillPeriods";
export { importMoney, type ImportResult } from "./commands/importMoney";
export { defaultCategoryNames } from "./default-names";
export { createExpense } from "./commands/createExpense";
export { createShoppingExpenses, type ShoppingExpenses } from "./commands/createShoppingExpenses";
export {
  addDueIncomeForAllHouses,
  addMissingIncome,
  createRecurringIncome,
  deleteRecurringIncome,
  endIncomeOf,
  restoreRecurringIncome,
  updateRecurringIncome,
} from "./commands/income";
export {
  addOneOffIncome,
  deleteIncomeEntry,
  restoreIncomeEntry,
  updateIncomeEntry,
} from "./commands/incomeEntries";
export { deleteBill, restoreBill } from "./commands/deleteBill";
export { deleteExpense } from "./commands/deleteExpense";
export { removeBudget, setBudget } from "./commands/budgets";
export { addRefund, deleteRefund, restoreRefund, updateRefund } from "./commands/refunds";
export { restoreExpense } from "./commands/restoreExpense";
export { createStore, renameStore, setStoreHidden } from "./commands/stores";
export {
  archiveTag,
  createTag,
  deleteTag,
  renameTag,
  restoreTag,
  setExpenseTags,
  unarchiveTag,
} from "./commands/tags";
export { saveMoneyBasics } from "./commands/saveMoneyBasics";
export { setUpHouseMoney } from "./commands/setUpHouseMoney";
export { restoreBillPeriod, skipBillPeriod, updateBill } from "./commands/updateBill";
export { updateExpense } from "./commands/updateExpense";
export { FINANCE_ERROR_CODES, FinanceError, isFinanceError, type FinanceErrorCode } from "./errors";
export type { BillSummary } from "./queries/billSummary";
export {
  getBill,
  getBillPeriod,
  type BillDetails,
  type BillPeriodDetails,
  type BillPeriodView,
} from "./queries/getBill";
export { getExpense, type ExpenseDetails } from "./queries/getExpense";
export {
  getIncomeEntry,
  getRecurringIncome,
  listMonthIncome,
  listRecurringIncome,
  type IncomeEntry,
  type RecurringIncome,
} from "./queries/income";
export { getRefund, type RefundDetails } from "./queries/getRefund";
export { undoImport } from "./commands/undoImport";
export { listImports, type ImportSummary } from "./queries/listImports";
export { findImportRepeats } from "./queries/findImportRepeats";
export { getImportAnswers, type ImportAnswers } from "./queries/getImportAnswers";
export { listBills } from "./queries/listBills";
export { getBillLinks, type BillLink } from "./queries/getBillLinks";
export {
  getTagSummary,
  listTags,
  listTagTotals,
  searchTags,
  type Tag,
  type TagSummary,
  type TagTotal,
} from "./queries/tags";
export { listBillsNeedingPayer } from "./queries/listBillsNeedingPayer";
export { listStores, type Store } from "./queries/listStores";
export { listWaitingBills, type WaitingBill } from "./queries/listWaitingBills";
export {
  listBillPeriodsStartingToWait,
  type BillPeriodStartingToWait,
} from "./queries/listBillPeriodsStartingToWait";
export { getBillPeriodState, type BillPeriodState } from "./queries/getBillPeriodState";
export { findDefaultCategory } from "./queries/findDefaultCategory";
export { listExpensesBySource, type SourcedExpense } from "./queries/listExpensesBySource";
export { listCategories, type Category } from "./queries/listCategories";
export {
  DELETED_KINDS,
  listDeleted,
  type DeletedKind,
  type DeletedRecord,
} from "./queries/listDeleted";
export { getFirstMonth } from "./queries/getFirstMonth";
export { getMonthSummary } from "./queries/getMonthSummary";
export { getBudgetProgress, type BudgetProgress } from "./queries/getBudgetProgress";
export { listBudgets, type BudgetSetting } from "./queries/listBudgets";
export {
  getDashboard,
  TREND_MONTHS,
  type Dashboard,
  type MonthComparison,
} from "./queries/getDashboard";
export { getCategoryHistory, type CategoryHistory } from "./queries/getCategoryHistory";
export { getYear, yearSchema, type YearView } from "./queries/getYear";
export {
  getMonthsForExport,
  type ExportCategory,
  type ExportExpense,
  type ExportIncome,
  type ExportMonth,
  type ExportPerson,
  type MonthsForExport,
} from "./queries/getMonthsForExport";
export type { StoreTotal } from "./queries/storeTotals";
export type { BudgetTone } from "./arithmetic/budgetMonth";
export type { TrendMonth, TrendTotals } from "./arithmetic/trend";
export type { UpcomingPayment } from "./arithmetic/upcoming";
export {
  listMonthExpenses,
  type MonthBillRow,
  type MonthExpense,
  type MonthListItem,
} from "./queries/listMonthExpenses";
export {
  agorotSchema,
  amountSchema,
  billNameSchema,
  confirmPeriodSchema,
  countingSchema,
  createBillSchema,
  moneyBasicsSchema,
  type MoneyBasicsInput,
  createCategorySchema,
  updateCategorySchema,
  refundSchema,
  removeBudgetSchema,
  setBudgetSchema,
  type SetBudgetInput,
  updateRefundSchema,
  type RefundInput,
  createRecurringIncomeSchema,
  oneOffIncomeSchema,
  updateIncomeEntrySchema,
  updateRecurringIncomeSchema,
  type CreateRecurringIncomeInput,
  type OneOffIncomeInput,
  createExpenseSchema,
  frequencySchema,
  scopeSchema,
  updateBillSchema,
  type Scope,
  type UpdateBillInput,
  spreadSideSchema,
  type ConfirmPeriodInput,
  type CreateBillInput,
  updateExpenseSchema,
  type CreateExpenseInput,
  type UpdateExpenseInput,
  categoryNameSchema,
  compareSchema,
  type Compare,
  daySchema,
  DEFAULT_CATEGORY_KEYS,
  descriptionSchema,
  idSchema,
  monthSchema,
  normaliseName,
  paymentMethodSchema,
  storeNameSchema,
  tagNameSchema,
  typedAmountSchema,
  type DefaultCategoryKey,
  type PaymentMethodInput,
  importSchema,
  MAX_IMPORT_ROWS,
  type ImportInput,
  type ImportAnswersAsked,
  type ImportLayout,
  type ImportMatch,
  importAnswersAskedSchema,
  EXPENSE_SOURCES,
  expenseOriginSchema,
  type ExpenseOrigin,
} from "./schemas";
