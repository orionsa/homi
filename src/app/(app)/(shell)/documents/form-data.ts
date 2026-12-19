import "server-only";

import type { Transaction } from "@/lib/db/transaction";
import { isReleased } from "@/lib/release";
import { listBills } from "@/modules/finance";
import type { HouseMember } from "@/modules/identity";
import { memberLabels } from "@/ui";

import type { FormBill, FormMember } from "./DocumentForm";

/** Who a document can be for (AC-1.3): every active member, kids included, by their short name. */
export function formMembers(members: readonly HouseMember[]): FormMember[] {
  const labels = memberLabels(members);
  return members.map((member) => ({
    id: member.id,
    label: labels.get(member.id) ?? member.displayName,
  }));
}

/**
 * The bills a document can be linked to (AC-1.7): the house's live bills
 * (not deleted, not ended), by name; null while `finance` isn't released.
 */
export async function formBills(tx: Transaction): Promise<FormBill[] | null> {
  if (!(await isReleased("finance"))) return null;
  return (await listBills(tx))
    .filter((bill) => bill.nextDueOn !== null)
    .map((bill) => ({ id: bill.id, name: bill.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
