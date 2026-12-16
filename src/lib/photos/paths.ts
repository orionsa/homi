/**
 * Photo paths and limits (spec 002, T006; research R9). Shared by the server
 * (uploading, serving) and the browser (shrinking a picture before upload),
 * so nothing here may use Node-only or server-only code.
 *
 * Paths in the `photos` bucket:
 *   <house id>/members/<member id>/<random id>.<webp|jpg>  a member's photo
 *   <house id>/house/<random id>.<webp|jpg>                the house's cover
 *   <house id>/tasks/<task id>/<random id>.<webp|jpg>      a photo on a task (spec 007)
 *   <house id>/events/<event id>/<random id>.<webp|jpg>    a photo on an event (spec 007)
 * The database checks the same shapes (identity.photo_house, migration 0010;
 * tasks.photo_house, migration 0018).
 */

export const PHOTOS_BUCKET = "photos";

/** The largest photo stored, in bytes (300 KB; FR-018, SC-008). The bucket refuses bigger files. */
export const MAX_PHOTO_BYTES = 300 * 1024;

/**
 * The longest side, in pixels, a photo is shrunk to on the phone. A photo on
 * a task or an event is as big as a cover, so a broken part stays readable
 * (spec 007, research R8).
 */
export const MAX_PHOTO_SIDE = { member: 512, cover: 1600, attachment: 1600 } as const;
export type PhotoKind = keyof typeof MAX_PHOTO_SIDE;

/** The picture types stored, with their file extension. */
export const PHOTO_TYPES = { "image/webp": "webp", "image/jpeg": "jpg" } as const;
export type PhotoType = keyof typeof PHOTO_TYPES;

export function isPhotoType(value: unknown): value is PhotoType {
  return typeof value === "string" && Object.hasOwn(PHOTO_TYPES, value);
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const FILE = `${UUID}\\.(webp|jpg)`;
const PHOTO_PATH = new RegExp(
  `^${UUID}/(house/${FILE}|members/${UUID}/${FILE}|tasks/${UUID}/${FILE}|events/${UUID}/${FILE})$`,
);

/** Whether a path has the shape of one of our photos (and nothing else, such as "../"). */
export function isPhotoPath(path: string): boolean {
  return PHOTO_PATH.test(path);
}

/** A new path for a member's photo. `id` is a fresh random id (crypto.randomUUID()). */
export function memberPhotoPath(houseId: string, memberId: string, type: PhotoType, id: string) {
  return `${houseId}/members/${memberId}/${id}.${PHOTO_TYPES[type]}`;
}

/** A new path for the house's cover photo. `id` is a fresh random id (crypto.randomUUID()). */
export function houseCoverPath(houseId: string, type: PhotoType, id: string) {
  return `${houseId}/house/${id}.${PHOTO_TYPES[type]}`;
}

/** A new path for a photo on a task or an event. `id` is a fresh random id (crypto.randomUUID()). */
export function attachmentPhotoPath(
  houseId: string,
  owner: { taskId: string } | { eventId: string },
  type: PhotoType,
  id: string,
) {
  const folder = "taskId" in owner ? `tasks/${owner.taskId}` : `events/${owner.eventId}`;
  return `${houseId}/${folder}/${id}.${PHOTO_TYPES[type]}`;
}

/** Where the app serves a stored photo (src/app/photos/[...path]), or nothing. */
export function photoUrl(path: string | null | undefined): string | undefined {
  return path && isPhotoPath(path) ? `/photos/${path}` : undefined;
}

/** The picture type a stored path holds, from its extension. */
export function photoTypeOf(path: string): PhotoType {
  return path.endsWith(".webp") ? "image/webp" : "image/jpeg";
}
