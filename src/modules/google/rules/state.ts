import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";

import { z } from "zod";

/**
 * The `state` that travels through Google's screen and back (spec 011,
 * research R3). It says where the person started from, so the fixed test
 * address can pass Google's code on to their preview, and it holds a random
 * value that must match a cookie in their browser, so a link from someone
 * else can't attach another Google account to their Homi. It also says what the
 * visit is for, so the one return address knows what to save (spec 013,
 * research R2).
 *
 * It's signed, not encrypted: nothing in it is secret. Pure: the key and the
 * time are passed in.
 */

/** How long a person has on Google's screen. The two cookies last as long. */
export const STATE_MINUTES = 10;

/** The lasting connections a visit to Google's screen can make: the Sheets export's, or Calendar sync's. */
export const CONNECTION_PURPOSES = ["drive", "calendar"] as const;
export type ConnectionPurpose = (typeof CONNECTION_PURPOSES)[number];
/** What a visit is for: one of those, or choosing a spreadsheet to import, which connects nothing (spec 015). */
export type ConnectPurpose = ConnectionPurpose | "import";

const payloadSchema = z.object({
  /** The random value that must match the cookie. */
  nonce: z.string().min(20).max(100),
  /** The Homi member who started: someone else who signs in meanwhile can't finish. */
  memberId: z.string().min(1).max(100),
  /** The address the person started from: scheme and host only. */
  origin: z.url().max(300),
  /** Left out before spec 013, when there was only the export. */
  purpose: z.enum(CONNECTION_PURPOSES).default("drive"),
  /**
   * Set when the visit chooses a spreadsheet to import. Written beside
   * `purpose: "drive"`, whose permission it uses, and not as a third purpose:
   * a preview's answer comes through the fixed test address, which runs the
   * code of the last merge. That code ignores a field it doesn't know and
   * passes the answer on, but would refuse a purpose it doesn't know.
   */
  choosing: z.literal(true).optional(),
  /** When it was signed, in milliseconds. */
  at: z.number().int(),
});

export type ConnectState = {
  nonce: string;
  memberId: string;
  origin: string;
  purpose: ConnectPurpose;
};

/** The signing key: made from the token key, but never the same as it. */
function signingKey(tokenKey: Buffer): Buffer {
  return Buffer.from(hkdfSync("sha256", tokenKey, Buffer.alloc(0), "homi-google-state-v1", 32));
}

function signatureOf(payload: string, tokenKey: Buffer): Buffer {
  return createHmac("sha256", signingKey(tokenKey)).update(payload).digest();
}

export function signState(
  { nonce, memberId, origin, purpose }: ConnectState,
  tokenKey: Buffer,
  now: Date,
): string {
  const payload = Buffer.from(
    JSON.stringify({
      nonce,
      memberId,
      origin,
      ...(purpose === "import" ? { purpose: "drive", choosing: true } : { purpose }),
      at: now.getTime(),
    }),
  ).toString("base64url");
  return `${payload}.${signatureOf(payload, tokenKey).toString("base64url")}`;
}

/** What a `state` of ours says, however old it is, or null when it's changed or not ours. */
function readSigned(state: string, tokenKey: Buffer): z.infer<typeof payloadSchema> | null {
  const [payload, signature, ...rest] = state.split(".");
  if (!payload || !signature || rest.length > 0) return null;
  const given = Buffer.from(signature, "base64url");
  const expected = signatureOf(payload, tokenKey);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let content: unknown;
  try {
    content = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  return payloadSchema.safeParse(content).data ?? null;
}

/** What a `state` says, or null when it's changed, expired or not ours. */
export function readState(state: string, tokenKey: Buffer, now: Date): ConnectState | null {
  const signed = readSigned(state, tokenKey);
  if (!signed) return null;
  const age = now.getTime() - signed.at;
  // A little early is another server's clock; more than that isn't ours.
  if (age > STATE_MINUTES * 60_000 || age < -60_000) return null;
  const { nonce, memberId, origin } = signed;
  return { nonce, memberId, origin, purpose: visitOf(signed) };
}

/**
 * What a visit was for, also when it took too long: only to choose the screen
 * the person returns to. A `state` that isn't ours counts as the export's.
 */
export function purposeOf(state: string, tokenKey: Buffer): ConnectPurpose {
  const signed = readSigned(state, tokenKey);
  return signed ? visitOf(signed) : "drive";
}

const visitOf = ({ purpose, choosing }: z.infer<typeof payloadSchema>): ConnectPurpose =>
  choosing ? "import" : purpose;

/** Whether two random values are the same, without showing how much of them matches. */
export function sameValue(a: string, b: string): boolean {
  const [first, second] = [Buffer.from(a), Buffer.from(b)];
  return first.length === second.length && timingSafeEqual(first, second);
}

/** The fixed test address's host: `homi-git-test-<scope>.vercel.app`. */
const TEST_HOST = /^homi-git-test-([a-z0-9-]+)\.vercel\.app$/;

/** Whether this deployment is the fixed test address, by its Vercel branch address. */
export function isFixedTestHost(branchHost: string | undefined): boolean {
  return TEST_HOST.test(branchHost ?? "");
}

/**
 * Whether `origin` is one of this project's own branch previews
 * (`https://homi-git-<branch>-<scope>.vercel.app`), as seen from the fixed
 * test address. The scope is the end of that address, so it's never written
 * down here. The test address itself isn't "another preview".
 */
export function isProjectPreview(origin: string, testHost: string | undefined): boolean {
  const scope = TEST_HOST.exec(testHost ?? "")?.[1];
  if (!scope) return false;
  const match = /^https:\/\/(homi-git-[a-z0-9-]+)\.vercel\.app$/.exec(origin);
  if (!match) return false;
  const name = match[1]!;
  return (
    name !== `homi-git-test-${scope}` &&
    name.endsWith(`-${scope}`) &&
    // Something between "homi-git-" and "-<scope>": the branch.
    name.length > `homi-git--${scope}`.length
  );
}
