import { photoFileSchema } from "./storage";

/**
 * What a PhotoPicker sent with its form (src/ui/components/PhotoPicker.tsx):
 * a new, already shrunk picture under its name, "1" under `<name>_remove`
 * when the photo was removed, or neither when it was left as it was.
 */
export type PhotoChoice = { kind: "keep" } | { kind: "remove" } | { kind: "new"; file: Blob };

export function photoChoice(formData: FormData, name: string): PhotoChoice {
  const file = formData.get(name);
  if (file instanceof Blob && file.size > 0) {
    // Checked again here: the form can be sent by anything, not only the picker.
    const checked = photoFileSchema.safeParse(file);
    if (checked.success) return { kind: "new", file: checked.data };
    throw new Error("The photo isn't a WebP or JPEG under 300 KB.");
  }
  if (formData.get(`${name}_remove`) === "1") return { kind: "remove" };
  return { kind: "keep" };
}
