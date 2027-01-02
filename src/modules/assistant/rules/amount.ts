import { parseShekels } from "@/lib/money";

/**
 * Amounts (spec 016, AC-3.1; research R10): Homi never saves an amount the
 * person didn't write. That's a rule here, not a hope about the AI.
 */
export type ReadAmount =
  /** Its digits are in the message. */
  | { kind: "written"; agorot: number }
  /** Read from words ("two hundred"): the bot asks first, with a button. */
  | { kind: "check"; agorot: number }
  | { kind: "ask"; otherCurrency: boolean };

export function amountOf(
  read: { amount: string; amountWritten: string; currency: "ILS" | "other" | "not-said" },
  message: string,
): ReadAmount {
  if (read.currency === "other") return { kind: "ask", otherCurrency: true };
  const amount = parseShekels(read.amount);
  if (!amount.ok) return { kind: "ask", otherCurrency: false };
  if (amountsIn(message).has(amount.agorot)) return { kind: "written", agorot: amount.agorot };
  // The words it was read from have to be there too, or it was made up.
  const words = plain(read.amountWritten);
  return words !== "" && plain(message).includes(words)
    ? { kind: "check", agorot: amount.agorot }
    : { kind: "ask", otherCurrency: false };
}

/** Every amount written in digits: "paid 1,200 and 85.50" has two. */
export function amountsIn(message: string): Set<number> {
  const found = new Set<number>();
  for (const [digits] of message.matchAll(/\d(?:[\d.,]*\d)?/g)) {
    const amount = parseShekels(digits);
    if (amount.ok) found.add(amount.agorot);
  }
  return found;
}

const CURRENCY = /₪|ש["״']?ח|שקלים|שקל|shekels?|nis|ils/gi;

/** An amount typed as the answer to "how much?": "350", "₪350", "350 שקל". */
export function typedAmount(text: string): number | null {
  const amount = parseShekels(text.replace(CURRENCY, " ").trim());
  return amount.ok ? amount.agorot : null;
}

const plain = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();
