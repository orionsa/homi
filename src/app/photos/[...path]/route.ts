import { getSession } from "@/lib/auth";
import { isPhotoPath, photoTypeOf } from "@/lib/photos/paths";
import { readPhoto } from "@/lib/photos/storage";
import { isReleased } from "@/lib/release";

/**
 * A stored photo (spec 002, T006; contracts/routes.md `/photos/[...path]`).
 *
 * Read with the person's own session, so only members of the photo's house
 * get it (AC-4.4, AC-6.2); everyone else gets "not found", as if it didn't
 * exist. Each upload has a new name, so a photo never changes: the browser
 * may keep it privately for a year.
 */
export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404 });

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  if (!(await isReleased("houses"))) return notFound();
  if (!(await getSession())) return notFound();
  const path = (await params).path.join("/");
  if (!isPhotoPath(path)) return notFound();
  const photo = await readPhoto(path);
  if (!photo) return notFound();
  return new Response(photo, {
    headers: {
      "Content-Type": photoTypeOf(path),
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
