import type { MemberColor } from "@/ui";

// Made-up people for the gallery (not real data). Names are data, like a
// member's display name, so they aren't translated; some are Hebrew and some
// English, to show both kinds of initials.

/** A small household; the stack shows three of them and "+2". */
export const sampleMembers: { name: string; color: MemberColor }[] = [
  { name: "דנה כהן", color: 6 },
  { name: "Sam Lee", color: 9 },
  { name: "נועה לוי", color: 12 },
  { name: "Yossi Ben", color: 2 },
  { name: "Avi", color: 4 },
];

/** One person for each of the 12 member colours. */
export const colourPeople: { name: string; color: MemberColor }[] = [
  { name: "אורי לב", color: 1 },
  { name: "Ben Carter", color: 2 },
  { name: "מיכל אברהם", color: 3 },
  { name: "Leo Grant", color: 4 },
  { name: "שירה דוד", color: 5 },
  { name: "Ava Stone", color: 6 },
  { name: "תמר ניר", color: 7 },
  { name: "Eli Moss", color: 8 },
  { name: "רון גל", color: 9 },
  { name: "Mia Hart", color: 10 },
  { name: "נעם שגיא", color: 11 },
  { name: "Zoe Park", color: 12 },
];

/**
 * A drawn stand-in for a member's photo: a head and shoulders on a soft
 * background, as an inline image (the security policy allows `data:` images).
 */
export const samplePhoto = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
    `<rect width="64" height="64" fill="#fcd9b6"/>` +
    `<circle cx="32" cy="26" r="12" fill="#8a5a3c"/>` +
    `<ellipse cx="32" cy="60" rx="22" ry="16" fill="#3b6ea5"/>` +
    `</svg>`,
)}`;

/** A drawn stand-in for a house's cover photo: hills under a sky. */
export const sampleCover = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100">` +
    `<rect width="300" height="100" fill="#bfe3f5"/>` +
    `<circle cx="250" cy="25" r="12" fill="#ffd66b"/>` +
    `<ellipse cx="80" cy="110" rx="140" ry="50" fill="#7cbf7a"/>` +
    `<ellipse cx="230" cy="115" rx="120" ry="45" fill="#5aa35c"/>` +
    `</svg>`,
)}`;

/** The person with the photo. */
export const photoPerson: { name: string; color: MemberColor } = { name: "מאיה לוי", color: 10 };
