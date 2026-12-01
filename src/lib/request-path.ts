/**
 * The request proxy (src/proxy.ts) passes the address being visited to the
 * server code in this header, so a page or a server action can send someone
 * to sign-in and back to the same place.
 */
export const REQUEST_PATH_HEADER = "x-homi-path";
