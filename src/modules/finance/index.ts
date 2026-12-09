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
export { refundShares } from "./arithmetic/refundShares";
export { splitOverMonths } from "./arithmetic/splitOverMonths";
export {
  summarizeMonth,
  type BillPart,
  type CategoryTotal,
  type MonthSummary,
  type RealPart,
} from "./arithmetic/summarizeMonth";
