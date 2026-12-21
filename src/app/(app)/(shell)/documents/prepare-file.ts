import { DOCUMENT_FILE_MAX_BYTES } from "@/lib/document-files/paths";
import { shrinkPhoto } from "@/lib/photos/resize";

/**
 * Gets a chosen file ready to send (spec 010, AC-1.5; research R7). Browser
 * only. A PDF goes as it is, up to 3 MB; a photo is made smaller on the
 * phone first, as task photos are (1600 px, under 300 KB); anything else is
 * refused before it's sent. The server checks everything again.
 */
export type PreparedFile = { file: File } | { error: "file-too-big" | "file-type" };

const isPdf = (file: File) =>
  file.type === "application/pdf" || (file.type === "" && /\.pdf$/i.test(file.name));

export async function prepareDocumentFile(
  file: File,
  shrink: typeof shrinkPhoto = shrinkPhoto,
): Promise<PreparedFile> {
  if (isPdf(file)) {
    if (file.size > DOCUMENT_FILE_MAX_BYTES) return { error: "file-too-big" };
    return { file: new File([file], file.name, { type: "application/pdf" }) };
  }
  if (!file.type.startsWith("image/")) return { error: "file-type" };
  try {
    const photo = await shrink(file, "attachment");
    const extension = photo.type === "image/webp" ? "webp" : "jpg";
    // Keeps the photo's own name, with the extension of what it now is.
    const base = file.name.replace(/\.[^.]*$/, "") || "photo";
    return { file: new File([photo], `${base}.${extension}`, { type: photo.type }) };
  } catch {
    return { error: "file-type" };
  }
}
