import { fetchGooglePicture, googlePictureUrl } from "@/lib/photos/storage";
import { isReleased } from "@/lib/release";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * The signed-in person's own Google picture (spec 002, T006; research R9), for
 * the "you" step to offer it. The server fetches it, only from Google's
 * picture host, so pages keep showing images from Homi's own address
 * (content security policy `img-src 'self'`). "Not found" when there's none.
 */
export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404 });

export async function GET(): Promise<Response> {
  if (!(await isReleased("houses"))) return notFound();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return notFound();
  const url = googlePictureUrl(data.user.user_metadata);
  if (!url) return notFound();
  const picture = await fetchGooglePicture(url);
  if (!picture) return notFound();
  return new Response(picture, {
    headers: { "Content-Type": picture.type, "Cache-Control": "private, max-age=3600" },
  });
}
