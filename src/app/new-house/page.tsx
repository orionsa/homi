import { notFound, redirect } from "next/navigation";

import { getMembership, requireUser } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { isReleased, requireReleased } from "@/lib/release";
import { mayCreateHouse } from "@/modules/identity";

import { stepCount } from "../(app)/setup/next-step";
import { NewHouseForm } from "./NewHouseForm";

/**
 * Creating a house, the house step (spec 002, US1; contracts/routes.md
 * `/new-house`). For people without a house who are on the allowlist:
 * members go home (AC-1.9); anyone else gets "page not found" (AC-1.10).
 */
export default async function NewHousePage() {
  await requireReleased("houses");
  const user = await requireUser();
  if (await getMembership()) redirect("/");
  if (!(await withUserTransaction(user, mayCreateHouse))) notFound();
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4">
      <NewHouseForm totalSteps={stepCount(await isReleased("finance"))} />
    </main>
  );
}
