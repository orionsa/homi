import type { Transaction } from "@/lib/db/transaction";

/**
 * The name of a live document's current file, for the address that serves it
 * (`/document-files/<path>`, its `Content-Disposition`). Null when no live
 * document of the person's houses has this file now: the house rules decide
 * which documents they see.
 */
export async function fileNameOf(tx: Transaction, path: string): Promise<string | null> {
  const row = await tx
    .selectFrom("documents.documents")
    .select("file_name")
    .where("file_path", "=", path)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  return row?.file_name ?? null;
}
