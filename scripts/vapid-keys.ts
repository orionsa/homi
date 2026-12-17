/**
 * Prints a new push key pair (spec 008, research R3;
 * docs/runbooks/push-keys.md). Run it once per environment and copy the
 * values into Vercel (or .env.local). It writes no file: the private key
 * exists only in your terminal until you paste it.
 *
 * Usage: npm run vapid-keys
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { fileURLToPath } from "node:url";

import { generateVAPIDKeys } from "web-push";

/** The lines to print for a key pair, ready to paste. */
export function keyLines(keys: { publicKey: string; privateKey: string }): string[] {
  return [
    "A new push key pair. Copy these into one environment only (docs/runbooks/push-keys.md).",
    "The private key is secret: paste it into Vercel as Sensitive, never into a file in the repository.",
    "",
    `NEXT_PUBLIC_VAPID_PUBLIC_KEY=${keys.publicKey}`,
    `VAPID_PRIVATE_KEY=${keys.privateKey}`,
    "VAPID_SUBJECT=<the app's https address, for example https://homi.example.com>",
  ];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(keyLines(generateVAPIDKeys()).join("\n"));
}
