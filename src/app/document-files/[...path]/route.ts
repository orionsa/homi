import { getSession } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { documentFileTypeOf, isDocumentFilePath } from "@/lib/document-files/paths";
import { readDocumentFile } from "@/lib/document-files/storage";
import { isReleased } from "@/lib/release";
import { fileNameOf } from "@/modules/documents";

/**
 * A document's file (spec 010, T013; contracts/routes.md `/document-files/[...path]`).
 *
 * Read with the person's own session, so the bucket's rule decides: only a
 * live document's current file, of their own house (AC-8.1). Anything else
 * answers "not found", as if it didn't exist. A new file always has a new
 * path, so the browser may keep it privately for a year (AC-8.2). A PDF is
 * shown inline in a sandbox, so nothing in it can run as Homi.
 */
export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404 });

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  if (!(await isReleased("documents")) || !(await isReleased("tasks"))) return notFound();
  const user = await getSession();
  if (!user) return notFound();
  const path = (await params).path.join("/");
  if (!isDocumentFilePath(path)) return notFound();
  const name = await withUserTransaction(user, (tx) => fileNameOf(tx, path));
  if (name === null) return notFound();
  const file = await readDocumentFile(path);
  if (!file) return notFound();
  const type = documentFileTypeOf(path);
  const headers: Record<string, string> = {
    "Content-Type": type,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, max-age=31536000, immutable",
  };
  if (type === "application/pdf") {
    headers["Content-Security-Policy"] = "sandbox";
    headers["Content-Disposition"] = `inline; filename*=UTF-8''${headerName(name)}`;
  }
  return new Response(file, { headers });
}

/** A file name for `filename*` (RFC 5987): encodeURIComponent leaves ' ( ) * as they are. */
function headerName(name: string): string {
  return encodeURIComponent(name).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}
