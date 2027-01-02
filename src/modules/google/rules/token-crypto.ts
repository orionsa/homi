import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Encrypting an adult's Google refresh token (spec 011, research R4,
 * AC-6.6; spec 013, research R10). AES-256-GCM from Node's own crypto. Pure: the key is passed in,
 * never read from the settings here.
 *
 * What's stored: key version (1 byte), IV (12), tag (16), ciphertext.
 *
 * What the token is for and the connection's and the member's ids are mixed in as "associated data":
 * they aren't secret and aren't stored with it, but a value copied to
 * another person's row, or from the calendar's table to the export's, no
 * longer opens.
 */

/**
 * Whose token it is, and what it's for: the Sheets export's Drive, the
 * calendar, or one import's short access (spec 015, rules/visit.ts).
 */
export type TokenBinding = {
  purpose: "drive" | "calendar" | "import";
  connectionId: string;
  memberId: string;
};

/** The only version so far. A changed key means everyone connects again (R4). */
const KEY_VERSION = 1;
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = 1 + IV_BYTES + TAG_BYTES;

/** A stored token that doesn't open. Never says why, nor holds any of it. */
export class TokenUnreadableError extends Error {
  constructor() {
    super("A stored Google token can't be opened with this key");
    this.name = "TokenUnreadableError";
  }
}

/** The `GOOGLE_TOKEN_KEY` setting (base64) as the key's 32 bytes. */
export function tokenKeyFrom(setting: string): Buffer {
  const key = Buffer.from(setting, "base64");
  if (key.length !== KEY_BYTES) throw new Error("GOOGLE_TOKEN_KEY must be 32 bytes in base64");
  return key;
}

function associatedData({ purpose, connectionId, memberId }: TokenBinding): Buffer {
  return Buffer.from(`homi-${purpose}-token:${KEY_VERSION}:${connectionId}:${memberId}`, "utf8");
}

/** Encrypts a token for one connection. Every call gives a different value. */
export function seal(token: string, key: Buffer, binding: TokenBinding): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(associatedData(binding));
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return Buffer.concat([Buffer.from([KEY_VERSION]), iv, cipher.getAuthTag(), ciphertext]);
}

/** Decrypts a stored token, or throws `TokenUnreadableError`. */
export function open(secret: Uint8Array, key: Buffer, binding: TokenBinding): string {
  const stored = Buffer.from(secret);
  if (stored.length <= HEADER_BYTES || stored[0] !== KEY_VERSION) throw new TokenUnreadableError();
  const iv = stored.subarray(1, 1 + IV_BYTES);
  const tag = stored.subarray(1 + IV_BYTES, HEADER_BYTES);
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(associatedData(binding));
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(stored.subarray(HEADER_BYTES)),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new TokenUnreadableError();
  }
}
